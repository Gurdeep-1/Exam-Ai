"""Keep the UI's session recovery behavior stable across JWT library changes."""
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import jwt
from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.middleware.auth import _decode_token


class TestAccessToken(unittest.TestCase):
    def test_expiry_and_invalid_token_have_distinct_recovery_codes(self):
        with patch("app.middleware.auth.get_settings") as settings:
            key = settings.return_value.jwt_secret = uuid4().hex
            expired = jwt.encode({"id": "student", "version": 1, "exp": 1}, key, algorithm="HS256")
            for value, code in [(expired, "TOKEN_EXPIRED"), ("invalid", "INVALID_TOKEN")]:
                with self.subTest(code=code), self.assertRaises(HTTPException) as error:
                    _decode_token(value)
                self.assertEqual(error.exception.status_code, 401)
                self.assertEqual(error.exception.headers["X-Error-Code"], code)
