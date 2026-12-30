"""Queue exam notifications with the event and deliver them off the request path."""
import argparse
import asyncio
import ipaddress
import re
import smtplib
import ssl
from email.message import EmailMessage
from uuid import uuid4
from urllib.parse import urlsplit

import httpx
from email_validator import EmailNotValidError, validate_email

from app.config import get_settings
from app.database import connection
from app.logger import logger
from app.models.settings import PlatformSettings
from app.models.user import User


class GatewayRejected(Exception):
    """The SMS service explicitly rejected a request in a successful HTTP response."""


def _valid_host(host: str) -> bool:
    try:
        ipaddress.ip_address(host)
        return True
    except ValueError:
        pass
    try:
        domain = host.removesuffix(".").encode("idna").decode("ascii")
    except UnicodeError:
        return False
    return len(domain) <= 253 and all(
        re.fullmatch(r"[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?", label)
        for label in domain.split(".")
    )


def configuration_issues() -> dict[str, list[str]]:
    """Return field names only. No credentials or destinations leave the server."""
    cfg = get_settings()
    email = []
    sms = []
    if cfg.brevo_api_key:
        if not re.fullmatch(r"[!-~]+", cfg.brevo_api_key):
            email.append("BREVO_API_KEY")
    elif not _valid_host(cfg.smtp_host):
        email.append("SMTP_HOST")
    if not cfg.brevo_api_key and not 1 <= cfg.smtp_port <= 65535:
        email.append("SMTP_PORT")
    if not cfg.brevo_api_key and cfg.smtp_user and (not cfg.smtp_user.strip() or cfg.smtp_user != cfg.smtp_user.strip()):
        email.append("SMTP_USER")
    elif not cfg.brevo_api_key and bool(cfg.smtp_user) != bool(cfg.smtp_password):
        email.append("SMTP_PASSWORD" if cfg.smtp_user else "SMTP_USER")
    for name, value in (("SMTP_FROM", cfg.smtp_from), ("NOTIFICATION_EMAIL", cfg.notification_email)):
        try:
            validate_email(value, check_deliverability=False, allow_smtputf8=False)
        except EmailNotValidError:
            email.append(name)
    try:
        url = urlsplit(cfg.sms_webhook_url)
        if (url.scheme != "https" or not _valid_host(url.hostname or "") or url.username is not None or url.fragment
                or url.port == 0 or any(c.isspace() for c in cfg.sms_webhook_url)):
            sms.append("SMS_WEBHOOK_URL")
    except ValueError:
        sms.append("SMS_WEBHOOK_URL")
    if not re.fullmatch(r"[!-~]+", cfg.sms_webhook_token):
        sms.append("SMS_WEBHOOK_TOKEN")
    if not re.fullmatch(r"\+[1-9][0-9]{6,14}", cfg.sms_to):
        sms.append("SMS_TO")
    return {"email": email, "sms": sms}


def transport_ready(channel: str) -> bool:
    # OTPs have an explicit recipient and do not use the global alert destination.
    destination = "NOTIFICATION_EMAIL" if channel == "email" else "SMS_TO"
    return not any(field != destination for field in configuration_issues()[channel])


def capabilities() -> dict[str, bool]:
    return {key: not errors for key, errors in configuration_issues().items()}


async def enqueue(attempt, flag=None):
    doc = await PlatformSettings.first("key = %s", ("global",))
    if not doc:
        return
    prefs = doc.notifications
    ready = capabilities()
    channels = []
    if prefs.dashboard_push:
        channels.append("dashboard")
    recipients = []
    if (prefs.email_on_flag if flag else prefs.email_on_submit) and transport_ready("email"):
        recipients = await User.rows("notify_email AND is_active AND role IN ('admin','superadmin')")
        if not recipients and ready["email"]:
            channels.append("email")
    if flag and flag.severity.value == "high" and prefs.sms_alerts and ready["sms"]:
        channels.append("sms")
    if not channels and not recipients:
        return
    event = flag.id if flag else attempt.id
    action = f"{flag.severity.value.title()} alert ({flag.type.value.replace('_', ' ')})" if flag else "Exam submitted"
    message = f"{action} · Exam {attempt.exam_id} · Attempt {attempt.id}"
    async with connection() as conn:
        for recipient in recipients:
            await conn.execute("""
                INSERT INTO notification_queue (event_id, channel, exam_id, message, recipient_id)
                VALUES (%s, 'email', %s, %s, %s) ON CONFLICT DO NOTHING
            """, (f"{event}:{recipient.id}", attempt.exam_id, message, recipient.id))
        for channel in channels:
            await conn.execute("""
                INSERT INTO notification_queue (event_id, channel, exam_id, message)
                VALUES (%s, %s, %s, %s) ON CONFLICT DO NOTHING
            """, (event, channel, attempt.exam_id, message))


def send_email(message, destination=None, *, subject=None):
    cfg = get_settings()
    if cfg.brevo_api_key:
        # Render Free blocks SMTP. Never fall back to a second provider after
        # an uncertain delivery, which could result in duplicate messages.
        response = httpx.post(
            "https://api.brevo.com/v3/smtp/email", timeout=10,
            headers={"api-key": cfg.brevo_api_key},
            json={"sender": {"email": cfg.smtp_from, "name": "ExamAI"},
                  "to": [{"email": destination or cfg.notification_email}],
                  "subject": subject or "ExamAI " + message.split(" · ")[0],
                  "textContent": message},
        )
        response.raise_for_status()
        if not response.json().get("messageId"):
            raise GatewayRejected()
        return
    mail = EmailMessage()
    mail["From"] = cfg.smtp_from
    mail["To"] = destination or cfg.notification_email
    mail["Subject"] = subject or "ExamAI " + message.split(" · ")[0]
    mail.set_content(message, cte="quoted-printable")
    context = ssl.create_default_context()
    implicit = cfg.smtp_port == 465
    smtp = (smtplib.SMTP_SSL(cfg.smtp_host, cfg.smtp_port, timeout=10, context=context)
            if implicit else smtplib.SMTP(cfg.smtp_host, cfg.smtp_port, timeout=10))
    with smtp:
        if not implicit:
            smtp.starttls(context=context)
        if cfg.smtp_user:
            smtp.login(cfg.smtp_user, cfg.smtp_password)
        smtp.send_message(mail)


async def send_sms(destination, message, event_id):
    cfg = get_settings()
    async with httpx.AsyncClient(timeout=10) as client:
        response = await client.post(
            cfg.sms_webhook_url,
            headers={"Authorization": f"Bearer {cfg.sms_webhook_token}", "Idempotency-Key": event_id},
            json={"to": destination, "message": message},
        )
        response.raise_for_status()
        # Some gateways report a rejection in a JSON body even with HTTP 200.
        if response.content and "json" in response.headers.get("content-type", "").lower():
            payload = response.json()
            if isinstance(payload, dict) and (
                payload.get("success") is False or payload.get("ok") is False
                or str(payload.get("status", "")).lower() in {"failed", "rejected", "error"}
            ):
                raise GatewayRejected()


async def deliver(job):
    cfg = get_settings()
    if job["channel"] == "email":
        address = None
        if job.get("recipient_id"):
            recipient = await User.get(job["recipient_id"])
            if not recipient or not recipient.notify_email or not recipient.is_active or recipient.role.value == "student":
                return
            address = recipient.email
        if not transport_ready("email") or (not address and not capabilities()["email"]):
            raise RuntimeError("Email delivery unavailable")
        await asyncio.to_thread(send_email, job["message"], address)
    elif job["channel"] == "sms":
        if not capabilities()["sms"]:
            raise RuntimeError("SMS gateway unavailable")
        await send_sms(cfg.sms_to, job["message"], job["event_id"])
    else:
        from app.socket_manager import sio
        await sio.emit("admin:notification", {"examId": job["exam_id"], "message": job["message"]},
                       room="admin:notifications")


async def process_one():
    # Lease work before contacting the provider. Do not hold a DB connection during I/O.
    async with connection() as conn:
        cur = await conn.execute("""
            UPDATE notification_queue SET tries = tries + 1, due_at = now() + interval '2 minutes'
            WHERE (event_id, channel) = (
                SELECT event_id, channel FROM notification_queue
                WHERE due_at <= now() AND tries < 4
                ORDER BY due_at LIMIT 1 FOR UPDATE SKIP LOCKED
            ) RETURNING *
        """)
        job = await cur.fetchone()
    if not job:
        return False
    try:
        await deliver(job)
    except Exception as error:
        logger.warning("Notification delivery failed", channel=job["channel"], tries=job["tries"],
                       error_type=type(error).__name__)
    else:
        async with connection() as conn:
            await conn.execute("DELETE FROM notification_queue WHERE event_id = %s AND channel = %s",
                               (job["event_id"], job["channel"]))
    return True


async def monitor_notifications():
    while True:
        try:
            if await process_one():
                continue
        except Exception:
            logger.exception("Could not process notifications")
        await asyncio.sleep(1)


def _failure_reason(error: Exception) -> str:
    # Never print third-party error bodies, addresses, hostnames or request URLs.
    if isinstance(error, smtplib.SMTPAuthenticationError):
        return "SMTP login rejected. Check SMTP_USER and SMTP_PASSWORD."
    if isinstance(error, smtplib.SMTPRecipientsRefused):
        return "Recipient rejected. Check NOTIFICATION_EMAIL."
    if isinstance(error, smtplib.SMTPSenderRefused):
        return "Sender rejected. Check SMTP_FROM."
    if isinstance(error, smtplib.SMTPNotSupportedError):
        return "Required SMTP feature unavailable. Check TLS and authentication settings."
    if isinstance(error, ssl.SSLError):
        return "TLS handshake failed. Check the server certificate and port."
    if isinstance(error, GatewayRejected):
        return "Gateway rejected the message. Check the recipient and provider settings."
    if isinstance(error, httpx.HTTPStatusError):
        return f"Gateway returned HTTP {error.response.status_code}."
    if isinstance(error, (TimeoutError, httpx.TimeoutException)):
        return "Timeout. Check provider records before resending."
    if isinstance(error, (OSError, httpx.TransportError)):
        return "Connection failed. Check host, port and TLS settings."
    return "Acceptance could not be confirmed. Check provider records before resending."


async def check_delivery(send_test: str | None = None) -> int:
    issues = configuration_issues()
    channels = ("email", "sms") if send_test in (None, "both") else (send_test,)
    failed = False
    for channel in channels:
        fields = issues[channel]
        if fields:
            print(f"{channel.upper()} needs " + ", ".join(fields))
            failed = True
        elif send_test is None:
            print(f"{channel.upper()} configuration is valid")
        else:
            event_id = uuid4().hex
            try:
                await deliver({
                    "channel": channel, "event_id": event_id,
                    "message": f"Delivery test · ExamAI reference {event_id[:8]}. No action needed.",
                })
            except Exception as error:
                print(f"{channel.upper()} test failed. " + _failure_reason(error))
                failed = True
            else:
                print(f"{channel.upper()} test {event_id[:8]} accepted by provider. Confirm receipt separately.")
    if send_test is None:
        print("Configuration only. No messages sent.")
    return int(failed)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Validate ExamAI notification settings without sending.")
    parser.add_argument("--send-test", choices=("email", "sms", "both"),
                        help="Send one test per selected channel to configured recipients. Charges may apply.")
    raise SystemExit(asyncio.run(check_delivery(parser.parse_args().send_test)))
