"""Verify routing and provider requests without sending messages."""
import io
import sys
import httpx
import unittest
from contextlib import asynccontextmanager
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import notifications
from app.config import Settings
from app.models.settings import PlatformSettings


class TestNotifications(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        config = Settings(_env_file=None, brevo_api_key="", smtp_host="mail.example.org", smtp_port=587,
                          smtp_user="demo", smtp_password="test-only", smtp_from="sender@example.org",
                          notification_email="admin@example.org", sms_webhook_url="https://sms.example.org/send",
                          sms_webhook_token="test-only", sms_to="+15550100000")
        self.enterContext(patch.object(notifications, "get_settings", return_value=config))

    async def test_https_mail_without_smtp(self):
        cfg = notifications.get_settings()
        cfg.smtp_host = cfg.notification_email = ""
        cfg.brevo_api_key = "synthetic"
        self.assertTrue(notifications.transport_ready("email"))
        self.assertFalse(notifications.capabilities()["email"])
        with patch.object(httpx, "post") as send, patch("smtplib.SMTP") as smtp:
            send.return_value.json.return_value = {"messageId": "mock"}
            notifications.send_email("sample", "student@example.org", subject="ExamAI verification")
            self.assertEqual(send.call_args.args[0], "https://api.brevo.com/v3/smtp/email")
            self.assertEqual(send.call_args.kwargs["headers"], {"api-key": "synthetic"})
            payload = send.call_args.kwargs["json"]
            self.assertEqual(payload["to"], [{"email": "student@example.org"}])
            self.assertEqual(payload["textContent"], "sample")
            self.assertEqual(payload["sender"]["email"], cfg.smtp_from)
            send.return_value.json.return_value = {"error": "invalid sender"}
            cfg.notification_email = "alerts@example.org"
            with self.assertRaises(notifications.GatewayRejected):
                await notifications.deliver(dict(channel="email", message="sample alert"))
            self.assertEqual(send.call_args.kwargs["json"]["to"], [{"email": cfg.notification_email}])
            smtp.assert_not_called()

    async def test_configuration_checks_do_not_expose_values(self):
        self.assertEqual(notifications.capabilities(), {"email": True, "sms": True})
        config = notifications.get_settings()
        config.smtp_from = "invalid-address"
        config.smtp_port = 0
        config.smtp_password = ""
        config.sms_to = "555"
        config.sms_webhook_url = "https://example.org:invalid"
        config.sms_webhook_token = "invalid token"
        issues = notifications.configuration_issues()
        self.assertCountEqual(issues["email"], ["SMTP_PORT", "SMTP_PASSWORD", "SMTP_FROM"])
        self.assertCountEqual(issues["sms"], ["SMS_TO", "SMS_WEBHOOK_URL", "SMS_WEBHOOK_TOKEN"])
        self.assertEqual(notifications.capabilities(), {"email": False, "sms": False})

    async def test_invalid_optional_smtp_setting_does_not_stop_other_channels(self):
        config = notifications.get_settings()
        config.smtp_port = Settings(_env_file=None, smtp_port="wrong").smtp_port
        config.smtp_host = "mail.example.org:587"
        self.assertCountEqual(notifications.configuration_issues()["email"], ["SMTP_HOST", "SMTP_PORT"])
        self.assertEqual(notifications.capabilities(), {"email": False, "sms": True})
        with patch.object(notifications, "deliver") as send, patch("sys.stdout", new=io.StringIO()):
            self.assertEqual(await notifications.check_delivery("email"), 1)
            send.assert_not_awaited()

    async def test_probe_requires_explicit_channel_and_redacts_errors(self):
        with patch.object(notifications, "deliver") as send, patch("sys.stdout", new=io.StringIO()) as output:
            self.assertEqual(await notifications.check_delivery(), 0)
            send.assert_not_awaited()
            send.side_effect = notifications.smtplib.SMTPAuthenticationError(535, b"private error text")
            self.assertEqual(await notifications.check_delivery("email"), 1)
            self.assertEqual(send.await_count, 1)
            self.assertEqual(send.await_args.args[0]["channel"], "email")
            self.assertIn("SMTP login rejected", output.getvalue())
            self.assertNotIn("private error text", output.getvalue())
            self.assertNotIn("@", output.getvalue())

    async def test_rejected_gateway_responses_are_not_successful(self):
        for status, body in [(403, {}), (200, {"success": False}), (200, {"status": "rejected"})]:
            response = httpx.Response(status, json=body, request=httpx.Request("POST", "https://example.org/private"))
            with patch.object(notifications.httpx, "AsyncClient") as provider, patch("sys.stdout", new=io.StringIO()) as output:
                client = provider.return_value.__aenter__.return_value
                client.post = AsyncMock(return_value=response)
                self.assertEqual(await notifications.check_delivery("sms"), 1)
                client.post.assert_awaited_once()
                self.assertNotIn("private", output.getvalue())

    async def test_implicit_tls(self):
        notifications.get_settings().smtp_port = 465
        with patch.object(notifications.smtplib, "SMTP_SSL") as provider:
            await notifications.deliver({"channel": "email", "message": "Exam submitted"})
            smtp = provider.return_value
            smtp.starttls.assert_not_called()
            smtp.login.assert_called_once()
            smtp.send_message.assert_called_once()

    async def test_delivery_adapters(self):
        job = {"channel": "email", "event_id": "test", "message": "Exam submitted"}
        with patch.object(notifications.smtplib, "SMTP") as provider:
            await notifications.deliver(job)
            smtp = provider.return_value
            smtp.starttls.assert_called_once()
            smtp.login.assert_called_once()
            self.assertEqual(smtp.send_message.call_args.args[0]["To"], "admin@example.org")
        with patch.object(notifications.httpx, "AsyncClient") as provider:
            client = provider.return_value.__aenter__.return_value
            client.post = AsyncMock(return_value=MagicMock())
            await notifications.deliver(dict(job, channel="sms"))
            self.assertEqual(client.post.call_args.kwargs["json"]["to"], "+15550100000")
            client.post.return_value.raise_for_status.assert_called_once()

    async def test_only_configured_events_are_queued(self):
        conn = AsyncMock()

        @asynccontextmanager
        async def connection():
            yield conn

        self.enterContext(patch.object(notifications.User, "rows", return_value=[]))
        doc = PlatformSettings()
        doc.notifications.sms_alerts = True
        self.enterContext(patch.object(PlatformSettings, "first", return_value=doc))
        self.enterContext(patch.object(notifications, "connection", connection))
        attempt = SimpleNamespace(id="attempt", exam_id="exam")
        flag = SimpleNamespace(id="flag", severity=SimpleNamespace(value="medium"),
                               type=SimpleNamespace(value="tab_switch"))
        for event, channels in [(None, ["dashboard"]), (flag, ["dashboard", "email"])]:
            await notifications.enqueue(attempt, event)
            self.assertEqual([call.args[1][1] for call in conn.execute.await_args_list], channels)
            conn.reset_mock()
        flag.severity.value = "high"
        await notifications.enqueue(attempt, flag)
        self.assertEqual([call.args[1][1] for call in conn.execute.await_args_list], ["dashboard", "email", "sms"])
        conn.reset_mock()
        doc.notifications.dashboard_push = False
        doc.notifications.email_on_flag = False
        doc.notifications.sms_alerts = False
        await notifications.enqueue(attempt, flag)
        conn.execute.assert_not_awaited()
