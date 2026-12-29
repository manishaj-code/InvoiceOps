"""AWS_LIVE decides the pipeline; unset keeps the existing AI_MODE behaviour (docs/31)."""

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

import app.main as app_main
from app.core.config import AiMode, AwsLive
from app.services.expense_provider import get_expense_provider
from tests.conftest import TEST_SECRET, make_settings

HEADERS = {"X-Internal-Secret": TEST_SECRET}


@pytest.mark.parametrize(
    ("aws_live", "ai_mode", "expected"),
    [
        (None, "demo", AiMode.DEMO),  # unset: today's behaviour
        (None, "live", AiMode.LIVE),
        ("yes", "demo", AiMode.LIVE),  # AI_MODE is ignored once AWS_LIVE is set
        ("yes", "live", AiMode.LIVE),
        ("no", "demo", AiMode.LOCAL),
        ("no", "live", AiMode.LOCAL),
        (" NO ", "live", AiMode.LOCAL),  # case and surrounding spaces are tolerated
        ("Yes", "demo", AiMode.LIVE),
    ],
)
def test_the_pipeline_in_force(aws_live: str | None, ai_mode: str, expected: AiMode) -> None:
    assert make_settings(aws_live=aws_live, ai_mode=ai_mode).mode is expected


@pytest.mark.parametrize("value", ["true", "1", "maybe", "n", "yess"])
def test_an_invalid_value_fails_at_boot_instead_of_defaulting(value: str) -> None:
    with pytest.raises(ValidationError):
        make_settings(aws_live=value)


def test_an_empty_value_counts_as_unset(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AWS_LIVE", "")
    assert make_settings().aws_live is None


def test_limits_have_the_approved_defaults() -> None:
    settings = make_settings()
    assert settings.local_max_pages == 10
    assert settings.local_extract_timeout_seconds == 120
    assert settings.local_max_concurrency == 1
    assert settings.local_max_document_bytes == 10 * 1024 * 1024


def test_local_mode_never_probes_aws_credentials(monkeypatch: pytest.MonkeyPatch) -> None:
    def forbidden(*_: object) -> bool:
        raise AssertionError("AWS credentials must not be looked up when AWS_LIVE=no")

    monkeypatch.setattr(app_main, "get_settings", lambda: make_settings(aws_live=AwsLive.NO))
    monkeypatch.setattr(app_main, "has_aws_configuration", forbidden)

    booted = app_main.create_app()

    assert booted.state.aws_configured is False


def test_health_reports_the_local_pipeline() -> None:
    from app.core.config import get_settings
    from app.main import app

    app.dependency_overrides[get_settings] = lambda: make_settings(aws_live="no")
    try:
        body = TestClient(app).get("/health").json()
    finally:
        app.dependency_overrides.clear()

    assert body["mode"] == "local"
    assert body["awsLive"] is False
    assert body["bedrockModelConfigured"] is False


def test_existing_modes_report_awslive_consistently(client: TestClient) -> None:
    body = client.get("/health").json()  # AI_MODE=demo, AWS_LIVE unset
    assert (body["mode"], body["awsLive"]) == ("demo", False)


def test_aws_routes_refuse_in_local_mode_and_create_no_client(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import app.services.expense_provider as expense
    from app.core.config import get_settings
    from app.main import app

    def forbidden(*_: object, **__: object) -> None:
        raise AssertionError("no AWS client may be created when AWS_LIVE=no")

    monkeypatch.setattr(expense, "create_client", forbidden)
    app.dependency_overrides[get_settings] = lambda: make_settings(aws_live="no")
    try:
        api = TestClient(app)
        started = api.post(
            "/internal/textract/expense-jobs",
            headers=HEADERS,
            files={"file": ("a.pdf", b"%PDF-1.4", "application/pdf")},
            data={"jobToken": "t1", "mimeType": "application/pdf"},
        )
        polled = api.get("/internal/textract/expense-jobs/j1", headers=HEADERS)
        normalised = api.post(
            "/internal/bedrock/normalize",
            headers=HEADERS,
            json={"result": {}, "context": {}},
        )
    finally:
        app.dependency_overrides.clear()

    for response in (started, polled):
        assert response.status_code == 409
        assert response.json()["error"]["code"] == "AWS_DISABLED"
    assert normalised.status_code in (400, 409)  # the body fails validation before the provider


def test_the_provider_dependency_itself_refuses(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.core.errors import AppError

    with pytest.raises(AppError) as raised:
        get_expense_provider(make_settings(aws_live="no"))
    assert raised.value.code == "AWS_DISABLED"
