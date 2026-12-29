import pytest
from fastapi.testclient import TestClient

from tests.conftest import TEST_SECRET

INTERNAL_ROUTES = [
    ("POST", "/internal/textract/expense-jobs"),
    ("GET", "/internal/textract/expense-jobs/job-1"),
    ("DELETE", "/internal/textract/expense-jobs/job-1/staging"),
    ("POST", "/internal/bedrock/normalize"),
]


@pytest.mark.parametrize(("method", "path"), INTERNAL_ROUTES)
@pytest.mark.parametrize("headers", [{}, {"X-Internal-Secret": "wrong"}])
def test_internal_routes_reject_missing_or_wrong_secret(
    client: TestClient, method: str, path: str, headers: dict[str, str]
) -> None:
    response = client.request(method, path, headers=headers)

    assert response.status_code == 401
    assert response.json()["error"]["code"] == "UNAUTHENTICATED"


def test_errors_carry_the_request_id(client: TestClient) -> None:
    response = client.post(
        "/internal/bedrock/normalize", headers={"X-Internal-Secret": TEST_SECRET}
    )

    assert response.status_code == 400
    error = response.json()["error"]
    assert error["code"] == "VALIDATION_FAILED"
    assert error["requestId"] == response.headers["X-Request-Id"]


def test_unknown_route_uses_the_error_envelope(client: TestClient) -> None:
    response = client.get("/nope")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"
