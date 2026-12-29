"""Tests run against a controlled environment, never the developer's `.env` values."""

import os
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

TEST_SECRET = "test-internal-secret-0123456789abcdef"

# Set before `app.main` is imported; real environment variables override the `.env` file.
os.environ["INTERNAL_SERVICE_SECRET"] = TEST_SECRET
os.environ["AI_MODE"] = "demo"
os.environ["LLM_PROVIDER"] = "none"  # no test may call Groq with a developer's key
os.environ.pop("AWS_LIVE", None)  # a pipeline switch in the shell must not leak into tests

from app.core.config import Settings, get_settings  # noqa: E402
from app.main import app  # noqa: E402


def make_settings(**overrides: object) -> Settings:
    values: dict[str, object] = {"internal_service_secret": TEST_SECRET, "ai_mode": "demo"}
    values.update(overrides)
    return Settings(_env_file=None, **values)  # type: ignore[arg-type]


@pytest.fixture
def client() -> Iterator[TestClient]:
    app.dependency_overrides[get_settings] = lambda: make_settings()
    yield TestClient(app)
    app.dependency_overrides.clear()
