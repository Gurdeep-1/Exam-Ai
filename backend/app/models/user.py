"""ExamAI — User Beanie document (mirrors Mongoose User.js)."""
from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Optional

import bcrypt
from beanie import Document, Indexed
from pydantic import EmailStr, Field


class UserRole(str, Enum):
    student = "student"
    admin = "admin"
    superadmin = "superadmin"


class User(Document):
    name: str = Field(..., min_length=2, max_length=100)
    email: Indexed(EmailStr, unique=True)  # type: ignore[valid-type]
    password: str = Field(..., min_length=6)
    role: UserRole = UserRole.student
    roll_number: Optional[str] = None
    institution: Optional[str] = None
    avatar: Optional[str] = None
    is_active: bool = True
    last_login: Optional[datetime] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    class Settings:
        name = "users"
        use_state_management = True

    def hash_password(self) -> None:
        """Hash the plain-text password in-place."""
        self.password = bcrypt.hashpw(
            self.password.encode("utf-8"), bcrypt.gensalt()
        ).decode("utf-8")

    def verify_password(self, candidate: str) -> bool:
        return bcrypt.checkpw(
            candidate.encode("utf-8"), self.password.encode("utf-8")
        )

    def to_safe_dict(self) -> dict:
        """Return camelCase user dict without password field."""
        return {
            "id": str(self.id),
            "name": self.name,
            "email": self.email,
            "role": self.role.value if isinstance(self.role, Enum) else self.role,
            "rollNumber": self.roll_number,
            "institution": self.institution,
            "avatar": self.avatar,
            "isActive": self.is_active,
            "lastLogin": self.last_login.isoformat() if self.last_login else None,
            "createdAt": self.created_at.isoformat() if self.created_at else None,
            "updatedAt": self.updated_at.isoformat() if self.updated_at else None,
        }

    @classmethod
    async def find_by_email(cls, email: str) -> Optional["User"]:
        return await cls.find_one(cls.email == email.lower())

    @classmethod
    async def find_by_roll_number(cls, roll_number: str) -> Optional["User"]:
        return await cls.find_one(cls.roll_number == roll_number)
