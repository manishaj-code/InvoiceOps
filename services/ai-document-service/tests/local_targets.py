"""Extraction-process targets for the runner tests.

They live in an importable module because the extraction runs in a spawned process, which
re-imports the target by name.
"""

import os
import sys
import time
from typing import Any

from app.core.limits import LocalLimits
from app.extractors.local_worker import worker_main


def valid_payload() -> dict[str, Any]:
    return {
        "providerMode": "LOCAL",
        "engine": {"name": "test", "version": "0", "ocr": None},
        "complete": True,
        "pageCount": 1,
        "warnings": [],
        "mapped": {
            "providerMode": "LOCAL",
            "pageCount": 1,
            "fields": [],
            "lineItems": [],
            "warnings": [],
            "rawPages": [],
        },
    }


def hang(conn: Any, data: bytes, mime_type: str, limits: LocalLimits) -> None:
    time.sleep(120)


def crash(conn: Any, data: bytes, mime_type: str, limits: LocalLimits) -> None:
    os._exit(3)  # as if the operating system killed the process


def slow_ok(conn: Any, data: bytes, mime_type: str, limits: LocalLimits) -> None:
    time.sleep(1.5)
    conn.send({"ok": True, "payload": valid_payload()})
    conn.close()


def fast_ok(conn: Any, data: bytes, mime_type: str, limits: LocalLimits) -> None:
    conn.send({"ok": True, "payload": valid_payload()})
    conn.close()


def breaks_contract(conn: Any, data: bytes, mime_type: str, limits: LocalLimits) -> None:
    conn.send({"ok": True, "payload": {"providerMode": "LOCAL"}})
    conn.close()


class _Spy:
    """Reports any disk write, temp file or network use seen by the audit hook."""

    def __init__(self, conn: Any, events: list[str]) -> None:
        self._conn = conn
        self._events = events

    def send(self, message: dict[str, Any]) -> None:
        if self._events:
            message = {
                "ok": False,
                "code": "AUDIT_VIOLATION",
                "status": 500,
                "message": "; ".join(self._events[:5]),
                "retryable": False,
            }
        self._conn.send(message)

    def close(self) -> None:
        self._conn.close()


def audited_worker(conn: Any, data: bytes, mime_type: str, limits: LocalLimits) -> None:
    """The real extraction, watched for anything that would put document data on disk."""
    sys.dont_write_bytecode = True  # import caches are not document data, but keep it exact
    events: list[str] = []

    def hook(event: str, args: tuple[Any, ...]) -> None:
        if event == "open":
            path, mode, flags = args
            if not isinstance(path, str | bytes | os.PathLike):
                return  # a pipe file descriptor, not a file
            writes = (isinstance(mode, str) and any(c in mode for c in "wax+")) or (
                isinstance(flags, int)
                and flags & (os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_APPEND)
            )
            if writes:
                events.append(f"write-open {os.fspath(path)!r}")
        elif event.startswith("tempfile.") or event in ("socket.connect", "socket.getaddrinfo"):
            events.append(event)

    sys.addaudithook(hook)
    worker_main(_Spy(conn, events), data, mime_type, limits)  # type: ignore[arg-type]
