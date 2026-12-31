"""Map validated domain records to relational columns. Queries use bound parameters."""

from typing import ClassVar, Self
from uuid import uuid4

from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field

from app.database import connection


class Record(BaseModel):
    table: ClassVar[str]
    id: str = Field(default_factory=lambda: uuid4().hex)

    @classmethod
    async def rows(cls, where="TRUE", params=(), *, suffix="") -> list[Self]:
        # Table names and SQL fragments come exclusively from application code.
        async with connection() as conn:
            cursor = await conn.execute(
                f"SELECT * FROM {cls.table} WHERE {where} {suffix}", params
            )
            return [cls.model_validate(row) for row in await cursor.fetchall()]

    @classmethod
    async def first(cls, where, params, *, lock=False):
        records = await cls.rows(
            where, params, suffix="LIMIT 1 FOR UPDATE" if lock else "LIMIT 1"
        )
        return records[0] if records else None

    @classmethod
    async def get(cls, identifier, *, lock=False):
        return await cls.first("id = %s", (identifier,), lock=lock)

    @classmethod
    async def count(cls, where="TRUE", params=()):
        async with connection() as conn:
            cursor = await conn.execute(
                f"SELECT count(*) AS total FROM {cls.table} WHERE {where}", params
            )
            return (await cursor.fetchone())["total"]

    def parameters(self):
        fields = self.model_dump(mode="json")
        return {
            key: Jsonb(value) if isinstance(value, (list, dict)) else value
            for key, value in fields.items()
        }

    async def insert(self, *, ignore_conflict=False) -> bool:
        fields = self.parameters()
        columns = ", ".join(fields)
        values = ", ".join(f"%({key})s" for key in fields)
        conflict = " ON CONFLICT DO NOTHING" if ignore_conflict else ""
        async with connection() as conn:
            cursor = await conn.execute(
                f"INSERT INTO {self.table} ({columns}) VALUES ({values}){conflict}", fields
            )
            return cursor.rowcount == 1

    async def save(self):
        fields = self.parameters()
        changes = ", ".join(f"{key} = %({key})s" for key in fields if key != "id")
        async with connection() as conn:
            await conn.execute(
                f"UPDATE {self.table} SET {changes} WHERE id = %(id)s", fields
            )

    async def delete(self):
        async with connection() as conn:
            await conn.execute(f"DELETE FROM {self.table} WHERE id = %s", (self.id,))
