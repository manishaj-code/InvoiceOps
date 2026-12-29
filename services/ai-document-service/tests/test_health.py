import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.aws import has_aws_configuration
from tests.conftest import TEST_SECRET, make_settings


def test_health_reports_mode_and_configuration_flags(client: TestClient) -> None:
    response = client.get("/health")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["mode"] == "demo"
    assert isinstance(body["awsConfigured"], bool)
    assert body["bedrockModelConfigured"] is False
    assert TEST_SECRET not in response.text


def test_request_id_is_echoed_when_safe_and_replaced_when_not(client: TestClient) -> None:
    assert client.get("/health", headers={"X-Request-Id": "abc-123"}).headers["X-Request-Id"] == (
        "abc-123"
    )
    unsafe = client.get("/health", headers={"X-Request-Id": "bad id with spaces"})
    assert unsafe.headers["X-Request-Id"] != "bad id with spaces"


def test_aws_is_not_configured_without_a_region() -> None:
    assert has_aws_configuration(make_settings(aws_region=None)) is False


def test_aws_is_configured_with_region_and_keys() -> None:
    settings = make_settings(
        aws_region="eu-west-1", aws_access_key_id="id", aws_secret_access_key="key"
    )
    assert has_aws_configuration(settings) is True


def test_short_internal_secret_is_rejected_at_boot() -> None:
    with pytest.raises(ValidationError):
        make_settings(internal_service_secret="too-short")
