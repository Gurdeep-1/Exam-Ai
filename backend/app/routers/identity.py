"""Verified student contacts, account recovery and staff account administration."""
import asyncio
import base64
import hmac
import re
import secrets
from datetime import UTC, datetime
from typing import Literal
from uuid import uuid4

import pyotp
import qrcode
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse
from limits import RateLimitItemPerMinute
from pydantic import EmailStr, Field, TypeAdapter
from qrcode.image.svg import SvgPathImage
from slowapi.util import get_remote_address

from app import notifications
from app.config import get_settings
from app.controllers.auth import start_session
from app.database import connection, transactional
from app.middleware.auth import get_current_user, require_roles
from app.middleware.authenticator import vault, verify_factor
from app.middleware.login_limits import login_limits
from app.models.user import User, UserRole
from app.schemas import CamelModel

router = APIRouter(prefix="/auth", tags=["identity"])
staff = require_roles("admin", "superadmin")
owner = require_roles("superadmin")
email_type = TypeAdapter(EmailStr)
send_limit = RateLimitItemPerMinute(5, 15)
factor_limit = RateLimitItemPerMinute(5, 5)


class Contact(CamelModel):
    destination: str = Field(min_length=3, max_length=254)

    def normalized(self):
        dest = self.destination.strip()
        if re.fullmatch(r"\+[1-9][0-9]{6,14}", dest):
            return "sms", dest
        try:
            return "email", email_type.validate_python(dest).lower()
        except ValueError:
            raise HTTPException(422, "Enter a valid email or phone with + and country code.")


class CodeRequest(Contact):
    purpose: Literal["register", "login", "reset"]
    role: Literal["student", "admin"] = "student"


class Confirmation(CamelModel):
    challenge_id: str = Field(pattern=r"^[0-9a-f]{32}$")
    code: str = Field(pattern=r"^[0-9]{6}$")
    name: str | None = Field(None, max_length=100)
    password: str | None = Field(None, min_length=8, max_length=72)
    roll_number: str | None = Field(None, max_length=60, pattern=r"^[^@+\s][^@]*$")
    institution: str | None = Field(None, max_length=150)
    authenticator_code: str | None = Field(None, pattern=r"^[0-9]{6}$")


class Reauth(CamelModel):
    password: str = Field(min_length=6, max_length=72)


class EmailAssignment(Reauth):
    email: EmailStr
    purpose: Literal["invite", "email"]


class FactorAction(Reauth):
    action: Literal["setup", "enable", "disable"]
    code: str | None = Field(None, pattern=r"^[0-9]{6}$")


class Recipients(CamelModel):
    ids: list[str] = Field(max_length=20)


def digest(challenge: str, code: str) -> str:
    return hmac.digest(get_settings().jwt_secret.encode(), f"otp:{challenge}:{code}".encode(), "sha256").hex()


def result(**data):
    return {"success": True, "data": data}


@router.get("/options")
async def options():
    return result(email=notifications.transport_ready("email"), sms=notifications.transport_ready("sms"))


async def issue(channel, destination, purpose, user=None, *, eligible=True):
    if not notifications.transport_ready(channel):
        raise HTTPException(503, "This delivery method is not configured. Use your password or contact the administrator.")
    if not login_limits.limiter.hit(send_limit, "delivery", destination):
        raise HTTPException(429, "Too many code requests. Try again in 15 minutes.")
    challenge = uuid4().hex
    code = f"{secrets.randbelow(1000000):06}"
    # Reserve the cooldown atomically. Never hold a connection while sending.
    async with connection() as conn:
        await conn.execute("DELETE FROM login_codes WHERE expires_at <= now()")
        cursor = await conn.execute("""
            INSERT INTO login_codes (id,purpose,destination,user_id,version,digest)
            VALUES (%s,%s,%s,%s,%s,%s)
            ON CONFLICT (purpose,destination) DO UPDATE SET
                id=EXCLUDED.id, user_id=EXCLUDED.user_id, version=EXCLUDED.version,
                digest=EXCLUDED.digest, attempts=0, issued_at=now(), expires_at=EXCLUDED.expires_at
            WHERE login_codes.issued_at <= now() - interval '60 seconds'
            RETURNING id
        """, (challenge, purpose, destination, user.id if user else None,
              user.session_version if user else None, digest(challenge, code) if eligible else ""))
        if not await cursor.fetchone():
            raise HTTPException(429, "Wait 60 seconds before requesting another code.")
    if eligible:
        action = {"register": "student registration", "login": "student sign-in",
                  "reset": "password reset", "email": "administrator email change",
                  "invite": "administrator invitation"}[purpose]
        text = f"ExamAI {action} code: {code}. Valid for 5 minutes. Do not share this code."
        if purpose == "invite":
            text += f"\nOpen {get_settings().client_url.rstrip('/')}/login?invite={challenge} to accept."
        try:
            if channel == "email":
                await asyncio.to_thread(notifications.send_email, text, destination, subject=f"ExamAI {action}")
            else:
                await notifications.send_sms(destination, text, challenge)
        except Exception:
            async with connection() as conn:
                await conn.execute("DELETE FROM login_codes WHERE id=%s", (challenge,))
            raise HTTPException(503, "Could not send the code. Please try again later.") from None
    return result(challengeId=challenge, expiresIn=300, resendAfter=60)


@router.post("/code/request")
async def request_code(body: CodeRequest, request: Request):
    channel, dest = body.normalized()
    if body.role == "admin" and (body.purpose != "reset" or channel != "email"):
        raise HTTPException(400, "Administrators sign in with a password.")
    login_limits.check_network(get_remote_address(request), student=body.role == "student")
    field = "phone" if channel == "sms" else "email"
    user = await User.first(f"{field}=%s", (dest,))
    if body.purpose == "register":
        return await issue(channel, dest, "register", eligible=user is None)
    eligible = user and user.is_active and (user.role == UserRole.student) == (body.role == "student")
    return await issue(channel, dest, body.purpose, user if eligible else None, eligible=bool(eligible))


async def use_challenge(body: Confirmation, actor=None):
    # Consume in the caller's transaction. Invalid guesses return normally so the
    # attempts counter commits, including when two requests arrive together.
    async with connection() as conn:
        cursor = await conn.execute("""
            SELECT * FROM login_codes WHERE id=%s AND expires_at > clock_timestamp()
                AND attempts < 5 FOR UPDATE
        """, (body.challenge_id,))
        row = await cursor.fetchone()
        if not row or (row["purpose"] == "email") != bool(actor):
            return None
        if actor and actor["id"] != row["user_id"]:
            return None
        if not hmac.compare_digest(row["digest"], digest(body.challenge_id, body.code)):
            await conn.execute("UPDATE login_codes SET attempts=attempts+1 WHERE id=%s", (body.challenge_id,))
            return None
        await conn.execute("DELETE FROM login_codes WHERE id=%s", (body.challenge_id,))
        return row


def invalid_code():
    return JSONResponse(status_code=400, content={
        "success": False, "message": "Invalid or expired code. Request a new code if needed.",
        "code": "INVALID_CODE",
    })


async def update_password(user, password):
    if not password or len(password.encode()) > 72:
        raise HTTPException(422, "Use a password of at least 8 characters and at most 72 bytes.")
    user.password = password
    await asyncio.to_thread(user.hash_password)


async def current_account(row):
    user = await User.get(row["user_id"], lock=True)
    if not user or not user.is_active or user.session_version != row["version"]:
        raise HTTPException(400, "This request is no longer valid.")
    return user


@router.post("/code/confirm")
@transactional
async def confirm(body: Confirmation):
    row = await use_challenge(body)
    if not row:
        return invalid_code()
    purpose, dest = row["purpose"], row["destination"]
    if purpose in ("register", "invite"):
        invite = purpose == "invite"
        if invite:
            # Signing out does not revoke an invitation. Recheck the issuer's authority.
            issuer = await User.get(row["user_id"], lock=True)
            if not issuer or not issuer.is_active or issuer.role != UserRole.superadmin:
                raise HTTPException(403, "Invitation no longer valid.")
        name = (body.name or "").strip()
        if len(name) < 2:
            raise HTTPException(422, "Enter your full name.")
        user = User(name=name, role=UserRole.admin if invite else UserRole.student,
                    email=dest if "@" in dest else None, phone=dest if "@" not in dest else None,
                    password="pending", roll_number=None if invite else body.roll_number,
                    institution=body.institution)
        await update_password(user, body.password)
        await user.insert()
        return await start_session(user)
    user = await current_account(row)
    if dest not in (user.email, user.phone):
        raise HTTPException(400, "The contact has changed.")
    if purpose == "reset":
        if user.totp_secret:
            check_factor_limit(user.id)
            verify_factor(user, body.authenticator_code)
        await update_password(user, body.password)
        user.session_version += 1
        user.updated_at = datetime.now(UTC)
        await user.save()
        return result(reset=True)
    if purpose != "login" or user.role != UserRole.student:
        raise HTTPException(403, "Use password sign-in.")
    return await start_session(user)


def check_factor_limit(user_id):
    if not login_limits.limiter.hit(factor_limit, "reauth", user_id):
        raise HTTPException(429, "Please wait five minutes before trying again.")


async def reauthenticate(user, password):
    check_factor_limit(user.id)
    if not await asyncio.to_thread(user.verify_password, password):
        raise HTTPException(400, "Current password is incorrect.")


@router.post("/authenticator")
@transactional
async def authenticator(body: FactorAction, actor=Depends(staff)):
    user = await User.get(actor["id"], lock=True)
    await reauthenticate(user, body.password)
    if body.action == "disable":
        if not user.totp_secret:
            raise HTTPException(400, "Authenticator is not active.")
        verify_factor(user, body.code)
        user.totp_secret = user.totp_counter = user.totp_pending = None
    else:
        if user.totp_secret:
            raise HTTPException(400, "Authenticator already active.")
        if body.action == "setup":
            secret = pyotp.random_base32()
            user.totp_pending = vault().encrypt(secret.encode()).decode()
            await user.save()
            uri = pyotp.TOTP(secret).provisioning_uri(name=user.email, issuer_name="ExamAI")
            svg = qrcode.make(uri, image_factory=SvgPathImage).to_string()
            return result(secret=secret, qr="data:image/svg+xml;base64," + base64.b64encode(svg).decode())
        verify_factor(user, body.code, enrolling=True)
        user.totp_secret, user.totp_pending = user.totp_pending, None
    user.session_version += 1
    return await start_session(user)


@router.post("/admin/email")
async def assign_email(body: EmailAssignment, actor=Depends(staff)):
    user = await User.get(actor["id"])
    await reauthenticate(user, body.password)
    if body.purpose == "invite" and user.role != UserRole.superadmin:
        raise HTTPException(403, "Only superadmins can invite administrators.")
    if body.purpose == "email" and await can_claim(user):
        raise HTTPException(409, "Claim superadmin access before changing the original sign-in email.")
    if await User.find_by_email(body.email):
        raise HTTPException(409, "Email already assigned.")
    return await issue("email", body.email.lower(), body.purpose, user)


@router.post("/admin/email/confirm")
@transactional
async def confirm_email(body: Confirmation, actor=Depends(staff)):
    row = await use_challenge(body, actor)
    if not row:
        return invalid_code()
    user = await current_account(row)
    user.email = row["destination"]
    user.session_version += 1
    return await start_session(user)


async def can_claim(user):
    return (user.role == UserRole.admin and bool(get_settings().bootstrap_admin_email)
            and user.email == get_settings().bootstrap_admin_email.lower()
            and not await User.count("role='superadmin'"))


@router.post("/admin/claim")
@transactional
async def claim(body: Reauth, actor=Depends(staff)):
    # Upgrade only the original, configured bootstrap administrator on an old installation.
    async with connection() as conn:
        await conn.execute("SELECT pg_advisory_xact_lock(491383)")
    user = await User.get(actor["id"], lock=True)
    if not await can_claim(user):
        raise HTTPException(403, "An owner is already assigned or this account is ineligible.")
    await reauthenticate(user, body.password)
    user.role = UserRole.superadmin
    user.session_version += 1
    return await start_session(user)


@router.get("/admin/accounts")
async def accounts(actor=Depends(staff)):
    user = await User.get(actor["id"])
    admins = await User.rows("role IN ('admin','superadmin') AND is_active", suffix="ORDER BY name") if user.role == UserRole.superadmin else [user]
    return result(canClaim=await can_claim(user), accounts=[
        dict(id=a.id, email=a.email, name=a.name, selected=a.notify_email) for a in admins
    ])


@router.put("/admin/recipients")
@transactional
async def recipients(body: Recipients, actor=Depends(owner)):
    async with connection() as conn:
        cursor = await conn.execute("SELECT id FROM users WHERE role IN ('admin','superadmin') AND is_active ORDER BY id FOR UPDATE")
        allowed = {row["id"] for row in await cursor.fetchall()}
        if not set(body.ids) <= allowed:
            raise HTTPException(422, "Select active administrators only.")
        await conn.execute("UPDATE users SET notify_email = (id = ANY(%s)) WHERE role IN ('admin','superadmin')",
                           (body.ids,))
    return result(saved=True)
