"""Temporary S3 copy of a document for asynchronous Textract (docs/11)."""

import hashlib
from typing import Any

from botocore.exceptions import BotoCoreError, ClientError

from app.core.aws_errors import provider_error
from app.core.documents import EXTENSIONS


def staging_key(job_token: str, data: bytes, mime_type: str) -> str:
    """Deterministic, so a retried job overwrites its own object."""
    return f"staging/{job_token}/{hashlib.sha256(data).hexdigest()}.{EXTENSIONS[mime_type]}"


class S3Staging:
    def __init__(self, client: Any, bucket: str) -> None:
        self._client = client
        self.bucket = bucket

    def put(self, job_token: str, data: bytes, mime_type: str) -> str:
        key = staging_key(job_token, data, mime_type)
        try:
            self._client.put_object(
                Bucket=self.bucket,
                Key=key,
                Body=data,
                ContentType=mime_type,
                ServerSideEncryption="AES256",
            )
        except (BotoCoreError, ClientError) as exc:
            raise provider_error(exc, "S3") from exc
        return key

    def delete(self, key: str) -> None:
        """Deleting a missing object succeeds, so repeats are safe."""
        try:
            self._client.delete_object(Bucket=self.bucket, Key=key)
        except (BotoCoreError, ClientError) as exc:
            raise provider_error(exc, "S3") from exc
