"""Failures of the local pipeline. Importable in the extraction process (no web framework).

`retryable` tells the backend worker whether another try can help. Messages are written for
users and never contain document content.
"""


class LocalFailure(Exception):
    def __init__(self, code: str, status: int, message: str, *, retryable: bool = False) -> None:
        super().__init__(message)
        self.code = code
        self.status = status
        self.message = message
        self.retryable = retryable


def no_text_found() -> LocalFailure:
    return LocalFailure(
        "LOCAL_NO_TEXT",
        422,
        "No readable text was found. The scan may be too faint, blurred or small to read; "
        "try a clearer copy.",
    )


def sideways_text() -> LocalFailure:
    return LocalFailure(
        "LOCAL_UNSUPPORTED_LAYOUT",
        422,
        "The page text is not set horizontally (a rotated or sideways page), which local "
        "processing cannot read yet. Rotate the page upright and upload it again.",
    )


def not_installed() -> LocalFailure:
    return LocalFailure(
        "LOCAL_NOT_INSTALLED",
        503,
        "The local processing libraries are not installed in this build. Install "
        "requirements-local.txt (or build the image without INSTALL_LOCAL=no) and restart.",
    )


def too_many_pages(pages: int, limit: int) -> LocalFailure:
    return LocalFailure(
        "LOCAL_TOO_MANY_PAGES",
        422,
        f"The document has {pages} pages; local processing accepts at most {limit}. "
        "Split the document and upload the parts.",
    )


def unreadable(reason: str) -> LocalFailure:
    return LocalFailure("LOCAL_UNREADABLE_DOCUMENT", 422, f"The document cannot be read: {reason}.")


def budget_exceeded(seconds: int) -> LocalFailure:
    return LocalFailure(
        "LOCAL_BUDGET_EXCEEDED",
        422,
        f"Processing exceeded the {seconds} second limit and was stopped. Try a smaller "
        "or simpler document, or ask an administrator to raise LOCAL_EXTRACT_TIMEOUT_SECONDS.",
    )


def no_text_layer() -> LocalFailure:
    return LocalFailure(
        "LOCAL_OCR_UNAVAILABLE",
        422,
        "The document has no text layer and reading scanned pages or images (OCR) is not "
        "available in this build.",
    )
