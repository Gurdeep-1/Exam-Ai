"""ExamAI User model."""
from __future__ import annotations

from datetime import UTC, datetime
from enum import Enum
from typing import Optional

import bcrypt
from pydantic import EmailStr, Field

from app.database import connection
from app.models.record import Record


class UserRole(str, Enum):
    student = "student"
    admin = "admin"
    superadmin = "superadmin"


class User(Record):
    name: str = Field(..., min_length=2, max_length=100)
    email: Optional[EmailStr] = None
    phone: Optional[str] = None
    totp_secret: Optional[str] = Field(default=None, repr=False)
    totp_counter: Optional[int] = None
    totp_pending: Optional[str] = Field(default=None, repr=False)
    notify_email: bool = False
    password: str = Field(..., min_length=6)
    role: UserRole = UserRole.student
    roll_number: Optional[str] = None
    institution: Optional[str] = None
    department: str = ""
    semester: str = ""
    class_name: str = ""
    avatar: Optional[str] = None
    session_version: int = 0
    is_active: bool = True
    last_login: Optional[datetime] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(UTC))

    table = "users"

    def hash_password(self) -> None:
        """Hash the plain-text password in-place."""
        if len(self.password.encode("utf-8")) > 72:
            from fastapi import HTTPException
            raise HTTPException(422, "Password exceeds the 72-byte maximum")
        self.password = bcrypt.hashpw(
            self.password.encode("utf-8"), bcrypt.gensalt()
        ).decode("utf-8")

    def verify_password(self, candidate: str) -> bool:
        return len(candidate.encode("utf-8")) <= 72 and bcrypt.checkpw(
            candidate.encode("utf-8"), self.password.encode("utf-8")
        )

    def to_safe_dict(self) -> dict:
        """Return camelCase user dict without password field."""
        return {
            "id": str(self.id),
            "name": self.name,
            "email": self.email,
            "phone": self.phone,
            "authenticatorEnabled": bool(self.totp_secret),
            "role": self.role.value if isinstance(self.role, Enum) else self.role,
            "rollNumber": self.roll_number,
            "institution": self.institution,
            "department": self.department,
            "semester": self.semester,
            "className": self.class_name,
            "avatar": self.avatar,
            "isActive": self.is_active,
            "lastLogin": self.last_login.isoformat() if self.last_login else None,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }

    @staticmethod
    async def student_summaries(ids: list[str]) -> dict[str, dict]:
        if not ids:
            return {}
        async with connection() as conn:
            cursor = await conn.execute(
                'SELECT id, name, email, roll_number AS "rollNumber" FROM users WHERE id = ANY(%s)',
                (ids,),
            )
            return {row["id"]: row for row in await cursor.fetchall()}

    @classmethod
    async def find_by_email(cls, email: str) -> Optional["User"]:
        return await cls.first("email = %s", (email.lower(),))

    @classmethod
    async def find_by_roll_number(cls, roll_number: str) -> Optional["User"]:
        return await cls.first("roll_number = %s", (roll_number,))
