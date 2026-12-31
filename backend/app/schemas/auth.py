"""ExamAI — Auth request/response Pydantic schemas."""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import EmailStr, Field

from app.schemas import CamelModel


class LoginRequest(CamelModel):
    email: str = Field(..., min_length=1)   # email or rollNumber
    password: str = Field(..., min_length=6)
    authenticator_code: str | None = Field(None, pattern=r"^[0-9]{6}$")
    role: Literal["admin", "student", "superadmin"]


class RegisterRequest(CamelModel):
    name: str = Field(..., min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(..., min_length=8)
    # Self-service registration must never be able to grant privileged roles.
    role: Literal["student"] = "student"
    roll_number: Optional[str] = Field(None, max_length=60, pattern=r"^[^@+\s][^@]*$")
    institution: Optional[str] = None


class RefreshRequest(CamelModel):
    refresh_token: str


class ChangePasswordRequest(CamelModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=8)
