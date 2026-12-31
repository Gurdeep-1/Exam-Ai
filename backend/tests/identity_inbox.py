"""Test-only ASGI entry point. Capture synthetic deliveries in a private temp directory."""
import json
import os
from pathlib import Path
from uuid import uuid4

from app import notifications

inbox = Path(os.environ["QA_INBOX"])


def capture(channel, destination, message):
    name = uuid4().hex
    path = inbox / name
    path.write_text(json.dumps({"channel": channel, "to": destination, "message": message}))
    path.rename(inbox / (name + ".json"))


def capture_email(message, destination=None, *, subject=None):
    capture("email", destination, message)


async def capture_sms(destination, message, event_id):
    capture("sms", destination, message)


notifications.send_email = capture_email
notifications.send_sms = capture_sms

from main import socket_app  # noqa: E402,F401
