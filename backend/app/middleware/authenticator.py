"""Authenticator enrollment and verification. Call with the user row locked."""
import base64
import hashlib
import hmac
import time

import pyotp
from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException

from app.config import get_settings
from app.models.user import User


def vault() -> Fernet:
    key = hmac.digest(get_settings().jwt_secret.encode(), b"examai/authenticator/v1", hashlib.sha256)
    return Fernet(base64.urlsafe_b64encode(key))


def verify_factor(user: User, code: str | None, *, enrolling=False):
    encrypted = user.totp_pending if enrolling else user.totp_secret
    if not encrypted and not enrolling:
        return
    if not code:
        raise HTTPException(401, "Enter your authenticator code.", headers={"X-Error-Code": "MFA_REQUIRED"})
    try:
        secret = vault().decrypt((encrypted or "").encode(), ttl=600 if enrolling else None).decode()
    except InvalidToken:
        raise HTTPException(400, "Authenticator setup expired or unavailable. Restart setup or contact support.")
    otp = pyotp.TOTP(secret)
    counter = int(time.time()) // otp.interval
    for step in (counter, counter - 1, counter + 1):
        if step > (user.totp_counter or 0) and hmac.compare_digest(otp.at(step * otp.interval), code):
            user.totp_counter = step
            return
    raise HTTPException(401, "Use a fresh authenticator code.", headers={"X-Error-Code": "MFA_INVALID"})
