"""Per-account login limits with separate shared-network and admin quotas."""

import math
import time

from fastapi import HTTPException
from limits import RateLimitItemPerMinute
from limits.storage import MemoryStorage
from limits.strategies import FixedWindowRateLimiter

from app.config import Settings, get_settings


class LoginLimits:
    def __init__(self, settings: Settings):
        self.limiter = FixedWindowRateLimiter(MemoryStorage())
        self.auth = RateLimitItemPerMinute(settings.rate_limit_auth_max, 15)
        self.students = RateLimitItemPerMinute(settings.rate_limit_student_ip_max, 15)
        self.failures = RateLimitItemPerMinute(settings.rate_limit_student_failures_per_minute)

    def _reject(self, limit, *key: str) -> None:
        reset = self.limiter.get_window_stats(limit, *key).reset_time
        delay = max(1, math.ceil(reset - time.time()))
        raise HTTPException(
            status_code=429,
            detail=f"Too many login attempts. Please retry in {delay} seconds.",
            headers={"X-Error-Code": "RATE_LIMITED", "Retry-After": str(delay)},
        )

    def check_network(self, address: str, *, student: bool) -> None:
        limit = self.students if student else self.auth
        scope = "school" if student else "staff"
        if not self.limiter.hit(limit, scope, address):
            self._reject(limit, scope, address)
        if student and not self.limiter.test(self.failures, "failures", address):
            self._reject(self.failures, "failures", address)

    def check_student(self, address: str, user_id: str) -> None:
        if not self.limiter.hit(self.auth, "student", address, user_id):
            self._reject(self.auth, "student", address, user_id)

    def record_failure(self, address: str) -> None:
        self.limiter.hit(self.failures, "failures", address)


login_limits = LoginLimits(get_settings())
