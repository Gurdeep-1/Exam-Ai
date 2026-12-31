"""Exercise TLS transports with short-lived loopback receivers and synthetic data."""
import asyncio
import ipaddress
import io
from types import SimpleNamespace
from uuid import uuid4

import psycopg
from dotenv import dotenv_values
from psycopg import sql
from psycopg.rows import dict_row
import json
import os
import ssl
import sys
import tempfile
import unittest
from datetime import UTC, datetime, timedelta
from email import message_from_bytes
from email.policy import default
from pathlib import Path
from unittest.mock import patch

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import notifications
from app.database import current_connection
from app.models.user import User, UserRole
from app.models.settings import PlatformSettings
from app.config import Settings


def loopback_tls(directory):
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "localhost")])
    now = datetime.now(UTC)
    certificate = (x509.CertificateBuilder().subject_name(name).issuer_name(name)
                   .public_key(key.public_key()).serial_number(x509.random_serial_number())
                   .not_valid_before(now - timedelta(minutes=1))
                   .not_valid_after(now + timedelta(hours=1))
                   .add_extension(x509.SubjectAlternativeName([
                       x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]), critical=False)
                   .sign(key, hashes.SHA256()))
    cert = directory / "test.crt"
    private = directory / "test.key"
    cert.write_bytes(certificate.public_bytes(serialization.Encoding.PEM))
    private.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                         serialization.NoEncryption()))
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(cert, private)
    return context, cert


class TestLoopbackDelivery(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        folder = self.enterContext(tempfile.TemporaryDirectory())
        self.tls, cert = loopback_tls(Path(folder))
        self.enterContext(patch.dict(os.environ, {"SSL_CERT_FILE": str(cert), "NO_PROXY": "127.0.0.1",
                                                 "no_proxy": "127.0.0.1"}))
        self.config = Settings(_env_file=None, brevo_api_key="", smtp_host="127.0.0.1", smtp_user="", smtp_password="",
                               smtp_from="sender@example.org", notification_email="admin@example.org",
                               sms_webhook_token="test-only", sms_to="+15550100000")
        self.enterContext(patch.object(notifications, "get_settings", return_value=self.config))
        self.job = {"event_id": "sample-1", "message": "High alert · Exam 123 · Attempt 456"}

    async def receiver(self, handler, tls=None):
        server = await asyncio.start_server(handler, "127.0.0.1", 0, ssl=tls)
        await self.enterAsyncContext(server)
        return server.sockets[0].getsockname()[1]

    async def smtp_receiver(self):
        received = []

        async def smtp(reader, writer):
            writer.write(b"220 localhost test\r\n")
            try:
                while line := await reader.readline():
                    cmd = line.split()[0].upper()
                    if cmd == b"EHLO":
                        if writer.get_extra_info("ssl_object"):
                            writer.write(b"250-localhost\r\n250 AUTH PLAIN\r\n")
                        else:
                            writer.write(b"250-localhost\r\n250 STARTTLS\r\n")
                    elif cmd == b"AUTH" and writer.get_extra_info("ssl_object"):
                        writer.write(b"235 authenticated\r\n")
                    elif cmd == b"STARTTLS":
                        writer.write(b"220 ready\r\n")
                        await writer.drain()
                        await writer.start_tls(self.tls)
                    elif cmd == b"DATA":
                        writer.write(b"354 send message\r\n")
                        data = await reader.readuntil(b"\r\n.\r\n")
                        received.append((writer.get_extra_info("ssl_object"), message_from_bytes(data[:-3], policy=default)))
                        writer.write(b"250 queued\r\n")
                    elif cmd == b"QUIT":
                        writer.write(b"221 bye\r\n")
                        break
                    else:
                        writer.write(b"250 OK\r\n")
                    await writer.drain()
            finally:
                writer.close()

        self.config.smtp_port = await self.receiver(smtp)
        self.config.smtp_user = "sender"
        self.config.smtp_password = "synthetic-only"
        self.enterContext(patch("socket.getfqdn", return_value="localhost.localdomain"))
        return received

    async def test_smtp_starttls(self):
        received = await self.smtp_receiver()
        await notifications.deliver(dict(self.job, channel="email"))
        tls, message = received[0]
        self.assertIsNotNone(tls)
        self.assertEqual(message["To"], self.config.notification_email)
        self.assertEqual(message.get_content().strip(), self.job["message"])

    async def sms_receiver(self, reject_first=False):
        received = []

        async def gateway(reader, writer):
            header = await reader.readuntil(b"\r\n\r\n")
            request, fields = header.split(b"\r\n", 1)
            headers = message_from_bytes(fields)
            data = await reader.readexactly(int(headers["Content-Length"]))
            received.append((request, headers, json.loads(data)))
            status = b"503 Unavailable" if reject_first and len(received) == 1 else b"202 Accepted"
            writer.write(b"HTTP/1.1 " + status + b"\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
            await writer.drain()
            writer.close()

        port = await self.receiver(gateway, self.tls)
        self.config.sms_webhook_url = f"https://127.0.0.1:{port}/send"
        return received

    async def test_sms_https_request(self):
        received = await self.sms_receiver()
        await notifications.deliver(dict(self.job, channel="sms"))
        request, headers, data = received[0]
        self.assertEqual(request, b"POST /send HTTP/1.1")
        self.assertEqual(headers["Authorization"], "Bearer test-only")
        self.assertEqual(headers["Idempotency-Key"], self.job["event_id"])
        self.assertEqual(data, {"to": self.config.sms_to, "message": self.job["message"]})

    async def test_explicit_delivery_probe(self):
        email = await self.smtp_receiver()
        sms = await self.sms_receiver()
        with patch("sys.stdout", new=io.StringIO()) as output:
            self.assertEqual(await notifications.check_delivery("both"), 0)
            self.assertEqual(output.getvalue().count("accepted by provider"), 2)
        self.assertEqual(len(email), 1)
        self.assertEqual(len(sms), 1)
        self.assertIn("Delivery test", email[0][1].get_content())
        self.assertIn("Delivery test", sms[0][2]["message"])

    async def test_queue_routing_deduplication_and_retry(self):
        root = Path(__file__).resolve().parents[2]
        dsn = os.environ.get("TEST_DATABASE_URL") or dotenv_values(root / ".env").get("TEST_DATABASE_URL")
        if not dsn:
            self.fail("A dedicated TEST_DATABASE_URL is required for queue verification")
        email = await self.smtp_receiver()
        sms = await self.sms_receiver(reject_first=True)
        # Use only a fresh schema and roll back even if an assertion fails.
        async with await psycopg.AsyncConnection.connect(dsn, row_factory=dict_row) as db:
            async with db.transaction(force_rollback=True):
                schema = sql.Identifier("delivery_" + uuid4().hex)
                await db.execute(sql.SQL("CREATE SCHEMA {}").format(schema))
                await db.execute(sql.SQL("SET LOCAL search_path TO {}").format(schema))
                for migration in sorted((root / "backend/migrations").glob("*.sql")):
                    await db.execute(migration.read_text())
                token = current_connection.set(db)
                try:
                    prefs = PlatformSettings()
                    prefs.notifications.dashboard_push = False
                    prefs.notifications.sms_alerts = True
                    prefs.notifications.email_on_submit = True
                    await prefs.insert()
                    attempt = SimpleNamespace(id="attempt", exam_id="exam")
                    flag = SimpleNamespace(id="flag", severity=SimpleNamespace(value="high"),
                                           type=SimpleNamespace(value="tab_switch"))
                    await notifications.enqueue(attempt)
                    await notifications.enqueue(attempt, flag)
                    await notifications.enqueue(attempt, flag)
                    for _ in range(3):
                        self.assertTrue(await notifications.process_one())
                    self.assertFalse(await notifications.process_one())
                    self.assertEqual(len(email), 2)
                    self.assertEqual({message["Subject"] for _, message in email},
                                     {"ExamAI Exam submitted", "ExamAI High alert (tab switch)"})
                    self.assertEqual(len(sms), 1)
                    cursor = await db.execute("SELECT channel, tries, due_at > now() AS waiting FROM notification_queue")
                    self.assertEqual(await cursor.fetchall(), [{"channel": "sms", "tries": 1, "waiting": True}])
                    await db.execute("UPDATE notification_queue SET due_at = now() WHERE channel = 'sms'")
                    self.assertTrue(await notifications.process_one())
                    self.assertEqual(len(sms), 2)
                    self.assertEqual([item[1]["Idempotency-Key"] for item in sms], ["flag", "flag"])
                    self.assertEqual(sms[0][2], sms[1][2])
                    cursor = await db.execute("SELECT 1 FROM notification_queue")
                    self.assertIsNone(await cursor.fetchone())

                    # Assigned administrators should each receive a separate message,
                    # even when the server has no fallback alert mailbox.
                    self.config.notification_email = ""
                    assigned = ["first@example.org", "second@example.org"]
                    for address in assigned:
                        await User(name="Staff", email=address, role=UserRole.admin,
                                   password="unused-test", notify_email=True).insert()
                    await notifications.enqueue(SimpleNamespace(id="assigned", exam_id="exam"))
                    self.assertTrue(await notifications.process_one())
                    self.assertTrue(await notifications.process_one())
                    self.assertFalse(await notifications.process_one())
                    self.assertCountEqual([msg["To"] for _, msg in email[2:]], assigned)
                finally:
                    current_connection.reset(token)
