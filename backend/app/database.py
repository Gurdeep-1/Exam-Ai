"""Async PostgreSQL pool, transactions and versioned schema migrations."""

from contextlib import asynccontextmanager
from contextvars import ContextVar
from functools import wraps
from pathlib import Path

from psycopg.rows import dict_row
from psycopg_pool import AsyncConnectionPool

from app.config import get_settings

pool: AsyncConnectionPool | None = None
current_connection = ContextVar("transaction_connection", default=None)


@asynccontextmanager
async def connection():
    active = current_connection.get()
    if active is not None:
        yield active
    else:
        if pool is None:
            raise RuntimeError("Database pool is closed")
        async with pool.connection() as conn:
            yield conn


def transactional(function):
    """Keep reads, row locks and writes together for one business operation."""

    @wraps(function)
    async def wrapped(*args, **kwargs):
        async with connection() as conn:
            token = current_connection.set(conn)
            try:
                return await function(*args, **kwargs)
            finally:
                current_connection.reset(token)

    return wrapped


async def configure_connection(conn):
    await conn.execute("SET TIME ZONE 'UTC'")
    await conn.commit()


async def connect_db():
    global pool
    pool = AsyncConnectionPool(
        get_settings().database_url,
        open=False,
        configure=configure_connection,
        # A hosted database can retire idle connections while the API sleeps.
        check=AsyncConnectionPool.check_connection if get_settings().is_production else None,
        min_size=1,
        max_size=12,
        kwargs={"row_factory": dict_row},
    )
    await pool.open(wait=True)
    async with connection() as conn:
        await conn.execute("SELECT pg_advisory_xact_lock(491382)")
        await conn.execute(
            "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)"
        )
        directory = Path(__file__).resolve().parents[1] / "migrations"
        for script in sorted(directory.glob("*.sql")):
            applied = await conn.execute(
                "SELECT 1 FROM schema_migrations WHERE name = %s", (script.name,)
            )
            if await applied.fetchone() is None:
                await conn.execute(script.read_text())
                await conn.execute(
                    "INSERT INTO schema_migrations VALUES (%s)", (script.name,)
                )


async def close_db():
    global pool
    if pool is not None:
        await pool.close()
        pool = None
