"""Live provider against botocore Stubber: stubbed AWS responses, no network call."""

from collections.abc import Iterator
from typing import Any

import boto3
import pytest
from botocore.exceptions import ConnectTimeoutError, NoCredentialsError
from botocore.stub import ANY, Stubber

from app.core.aws_errors import provider_error
from app.core.errors import AppError
from app.extractors.live_provider import LiveExpenseProvider
from app.extractors.provider import Document
from app.extractors.textract_client import TextractClient
from app.schemas.textract import JobStatus
from app.services.staging import S3Staging, staging_key
from tests.textract_shapes import response, summary

BUCKET = "test-bucket"
DOCUMENT = Document(b"%PDF-1.4 test", "application/pdf", "token-1", "invoice-1")
KEY = staging_key("token-1", DOCUMENT.data, DOCUMENT.mime_type)


def stubbed(service: str) -> tuple[Any, Stubber]:
    client = boto3.client(
        service, region_name="us-east-1", aws_access_key_id="x", aws_secret_access_key="y"
    )
    return client, Stubber(client)


@pytest.fixture
def aws() -> Iterator[tuple[LiveExpenseProvider, Stubber, Stubber]]:
    textract, textract_stub = stubbed("textract")
    s3, s3_stub = stubbed("s3")
    provider = LiveExpenseProvider(TextractClient(textract), S3Staging(s3, BUCKET))
    with textract_stub, s3_stub:
        yield provider, textract_stub, s3_stub
        textract_stub.assert_no_pending_responses()
        s3_stub.assert_no_pending_responses()


Aws = tuple[LiveExpenseProvider, Stubber, Stubber]

PUT = {
    "Bucket": BUCKET,
    "Key": KEY,
    "Body": ANY,
    "ContentType": "application/pdf",
    "ServerSideEncryption": "AES256",
}
START = {
    "DocumentLocation": {"S3Object": {"Bucket": BUCKET, "Name": KEY}},
    "ClientRequestToken": "token-1",
    "JobTag": "invoice-1",
}


def test_start_stages_the_document_then_starts_the_job(aws: Aws) -> None:
    provider, textract, s3 = aws
    s3.add_response("put_object", {}, PUT)
    textract.add_response("start_expense_analysis", {"JobId": "job-1"}, START)

    started = provider.start(DOCUMENT)

    assert (started.providerJobId, started.stagingKey) == ("job-1", KEY)
    assert started.providerMode == "LIVE"


def test_rejected_start_removes_the_staged_object(aws: Aws) -> None:
    provider, textract, s3 = aws
    s3.add_response("put_object", {}, PUT)
    textract.add_client_error("start_expense_analysis", "UnsupportedDocumentException")
    s3.add_response("delete_object", {}, {"Bucket": BUCKET, "Key": KEY})

    with pytest.raises(AppError) as error:
        provider.start(DOCUMENT)

    assert (error.value.code, error.value.status) == ("PROVIDER_REJECTED", 422)


def test_throttled_start_keeps_the_object_for_the_retry(aws: Aws) -> None:
    provider, textract, s3 = aws
    s3.add_response("put_object", {}, PUT)
    textract.add_client_error("start_expense_analysis", "ThrottlingException")

    with pytest.raises(AppError) as error:
        provider.start(DOCUMENT)

    assert error.value.code == "PROVIDER_UNAVAILABLE"
    assert error.value.details is not None and error.value.details["retryable"] is True


def test_reads_all_three_result_pages(aws: Aws) -> None:
    provider, textract, _ = aws
    for index, token in enumerate(["t2", "t3", None]):
        page = response(summary("OTHER", f"value-{index}"), pages=3)
        if token:
            page["NextToken"] = token
        expected: dict[str, Any] = {"JobId": "job-1", "MaxResults": 20}
        if index:
            expected["NextToken"] = f"t{index + 1}"
        textract.add_response("get_expense_analysis", page, expected)

    result = provider.get("job-1")

    assert (result.status, result.pagesRetrieved, result.complete) == (JobStatus.SUCCEEDED, 3, True)
    assert result.mapped is not None
    assert [f.rawText for f in result.mapped.fields] == ["value-0", "value-1", "value-2"]


def test_partial_success_is_mapped_with_its_warnings(aws: Aws) -> None:
    provider, textract, _ = aws
    page = response(
        summary("TOTAL", "5.00"),
        status="PARTIAL_SUCCESS",
        Warnings=[{"ErrorCode": "PAGE_FAILED", "Pages": [2]}],
    )
    textract.add_response("get_expense_analysis", page)

    result = provider.get("job-1")

    assert result.status == JobStatus.PARTIAL_SUCCESS
    assert result.mapped is not None and result.warnings == ["PAGE_FAILED (pages 2)"]


@pytest.mark.parametrize("status", ["IN_PROGRESS", "FAILED"])
def test_unfinished_or_failed_jobs_have_no_mapped_result(aws: Aws, status: str) -> None:
    provider, textract, _ = aws
    textract.add_response("get_expense_analysis", {"JobStatus": status, "StatusMessage": "details"})

    result = provider.get("job-1")

    assert (result.status, result.mapped, result.statusMessage) == (status, None, "details")


@pytest.mark.parametrize(
    ("code", "http_status", "retryable"),
    [
        ("ThrottlingException", 500, True),
        ("ProvisionedThroughputExceededException", 400, True),
        ("LimitExceededException", 400, True),
        ("InternalServerError", 500, True),
        ("InvalidS3ObjectException", 400, False),
        ("BadDocumentException", 400, False),
        ("AccessDeniedException", 400, False),
        ("InvalidJobIdException", 400, False),
    ],
)
def test_error_classification(aws: Aws, code: str, http_status: int, retryable: bool) -> None:
    provider, textract, _ = aws
    textract.add_client_error(
        "get_expense_analysis", code, "arn:aws:secret-detail", http_status_code=http_status
    )

    with pytest.raises(AppError) as error:
        provider.get("job-1")

    assert error.value.details is not None
    assert error.value.details["retryable"] is retryable
    assert code in error.value.message
    assert "secret-detail" not in error.value.message


def test_transport_errors_are_retryable_but_missing_credentials_are_not() -> None:
    timeout = provider_error(ConnectTimeoutError(endpoint_url="https://x"), "Textract")
    no_credentials = provider_error(NoCredentialsError(), "Textract")

    assert (timeout.status, no_credentials.status) == (503, 422)


@pytest.mark.parametrize(("mime", "extension"), [("image/jpeg", ".jpg"), ("image/png", ".png")])
def test_images_are_staged_with_their_own_extension(aws: Aws, mime: str, extension: str) -> None:
    provider, textract, s3 = aws
    s3.add_response("put_object", {}, {**PUT, "Key": ANY, "ContentType": mime})
    textract.add_response("start_expense_analysis", {"JobId": "job-1"})

    started = provider.start(Document(b"image-bytes", mime, "token-1"))

    assert started.stagingKey is not None and started.stagingKey.endswith(extension)


def test_tc_ocr_03_an_image_result_is_mapped(aws: Aws) -> None:
    provider, textract, s3 = aws
    s3.add_response("put_object", {}, {**PUT, "Key": ANY, "ContentType": "image/png"})
    textract.add_response("start_expense_analysis", {"JobId": "job-1"})
    textract.add_response("get_expense_analysis", response(summary("TOTAL", "42.00")))

    started = provider.start(Document(b"image-bytes", "image/png", "token-1"))
    result = provider.get(started.providerJobId)

    assert result.status == JobStatus.SUCCEEDED and result.mapped is not None
    assert [(f.fieldKey, f.rawText, f.page) for f in result.mapped.fields] == [
        ("amount.total", "42.00", 1)
    ]


def test_delete_staging(aws: Aws) -> None:
    provider, _, s3 = aws
    s3.add_response("delete_object", {}, {"Bucket": BUCKET, "Key": KEY})

    assert provider.delete_staging(KEY) is True
