"""Entry point of the extraction process (docs/31, section 6).

Runs in a spawned child so a stuck or oversized extraction can be killed and its memory
released. The document arrives as process arguments and the result leaves over a pipe: both
are in memory. Only the failure code and type are sent back on an unexpected error, never
document text.
"""

from multiprocessing.connection import Connection

from app.core.limits import LocalLimits
from app.extractors.local_errors import LocalFailure, not_installed
from app.schemas.local import LocalExtractionResponse


def extract(data: bytes, mime_type: str, limits: LocalLimits) -> LocalExtractionResponse:
    # Imported here so the service starts without the optional local libraries installed
    # (an AWS-only deployment); only an extraction in this process needs them.
    try:
        from app.extractors.image_text import read_image
        from app.extractors.pdf_text import read_pdf
    except ImportError as error:
        raise not_installed() from error

    if mime_type == "application/pdf":
        return read_pdf(data, limits)
    return read_image(data, limits)


def worker_main(conn: Connection, data: bytes, mime_type: str, limits: LocalLimits) -> None:
    try:
        response = extract(data, mime_type, limits)
        conn.send({"ok": True, "payload": response.model_dump(mode="json")})
    except LocalFailure as failure:
        conn.send(
            {
                "ok": False,
                "code": failure.code,
                "status": failure.status,
                "message": failure.message,
                "retryable": failure.retryable,
            }
        )
    except Exception as error:  # never forward the message: it may quote the document
        conn.send(
            {
                "ok": False,
                "code": "LOCAL_EXTRACTION_FAILED",
                "status": 500,
                "message": "The document could not be processed",
                "retryable": False,
                "errorType": type(error).__name__,
            }
        )
    finally:
        conn.close()
