"""Runs one local extraction in a child process with a hard time limit (docs/31, section 6).

The child receives the document in memory and answers over a pipe. It is killed when the time
budget ends or when the caller disconnects, so an abandoned request cannot keep consuming CPU
and memory. Nothing is stored here: the in-memory registry only stops the same job token from
running twice at once and bounds concurrency. Results are persisted by the backend.
"""

import asyncio
import logging
import multiprocessing
import time
from collections.abc import Awaitable, Callable
from multiprocessing.connection import Connection
from typing import Any

from pydantic import ValidationError

from app.core.errors import AppError
from app.core.limits import LocalLimits
from app.extractors.local_errors import budget_exceeded
from app.extractors.local_worker import worker_main
from app.schemas.local import LocalExtractionResponse

logger = logging.getLogger(__name__)

WorkerTarget = Callable[[Connection, bytes, str, LocalLimits], None]
Disconnected = Callable[[], Awaitable[bool]]

_POLL_SECONDS = 0.1
_KILL_WAIT_SECONDS = 5
_CONTEXT = multiprocessing.get_context("spawn")  # same behaviour on Windows and Linux


def _retryable(retryable: bool) -> dict[str, Any]:
    return {"retryable": retryable}


class LocalRunner:
    def __init__(self, limits: LocalLimits, target: WorkerTarget = worker_main) -> None:
        self.limits = limits
        self._target = target
        self._active: set[str] = set()  # job tokens being processed; memory only

    async def run(
        self, data: bytes, mime_type: str, job_token: str, is_disconnected: Disconnected
    ) -> LocalExtractionResponse:
        if job_token in self._active:
            raise AppError(
                "LOCAL_IN_PROGRESS", 409, "This job is already being processed", _retryable(True)
            )
        if len(self._active) >= self.limits.max_concurrency:
            raise AppError(
                "LOCAL_BUSY",
                503,
                "The extraction service is busy; try again shortly",
                _retryable(True),
            )
        self._active.add(job_token)
        started = time.monotonic()
        try:
            message = await self._ask_child(data, mime_type, is_disconnected)
        finally:
            self._active.discard(job_token)
        if not message["ok"]:
            logger.warning(
                "Local extraction failed code=%s type=%s",
                message["code"],
                message.get("errorType", "-"),
            )
            raise AppError(
                message["code"],
                message["status"],
                message["message"],
                _retryable(message["retryable"]),
            )
        try:
            response = LocalExtractionResponse.model_validate(message["payload"])
        except ValidationError as error:
            # A result that breaks the contract must never reach the backend as a success.
            logger.error(
                "Extraction process returned an invalid result: %d problems", error.error_count()
            )
            raise AppError(
                "LOCAL_INVALID_RESULT",
                500,
                "The extraction produced an invalid result",
                _retryable(False),
            ) from error
        logger.info(
            "Local extraction finished pages=%d ms=%d",
            response.pageCount,
            round((time.monotonic() - started) * 1000),
        )
        return response

    async def _ask_child(
        self, data: bytes, mime_type: str, is_disconnected: Disconnected
    ) -> dict[str, Any]:
        reader, writer = _CONTEXT.Pipe(duplex=False)
        process = _CONTEXT.Process(
            target=self._target, args=(writer, data, mime_type, self.limits), daemon=True
        )
        try:
            await asyncio.to_thread(process.start)
            writer.close()  # the parent only reads; this makes a dead child visible as EOF
            return await self._wait(reader, process, is_disconnected)
        finally:
            if process.is_alive():
                process.kill()
            if process.pid is not None:
                await asyncio.to_thread(process.join, _KILL_WAIT_SECONDS)
            reader.close()

    async def _wait(
        self, reader: Any, process: Any, is_disconnected: Disconnected
    ) -> dict[str, Any]:
        deadline = time.monotonic() + self.limits.timeout_seconds
        while True:
            answer = _answer(reader)
            if answer is not None:
                return answer
            if not process.is_alive():
                answer = _answer(reader)  # a message sent just before the process exited
                if answer is not None:
                    return answer
                logger.error(
                    "Extraction process ended without a result exitcode=%s", process.exitcode
                )
                raise AppError(
                    "LOCAL_WORKER_FAILED",
                    503,
                    "The extraction process stopped unexpectedly",
                    _retryable(True),
                )
            if time.monotonic() >= deadline:
                failure = budget_exceeded(self.limits.timeout_seconds)
                raise AppError(failure.code, failure.status, failure.message, _retryable(False))
            if await is_disconnected():
                raise AppError(
                    "LOCAL_CLIENT_DISCONNECTED", 499, "The caller went away", _retryable(True)
                )
            await asyncio.sleep(_POLL_SECONDS)


def _answer(reader: Any) -> dict[str, Any] | None:
    """The child's message, or None while there is none (or the pipe has ended)."""
    try:
        if reader.poll(0):
            message: dict[str, Any] = reader.recv()
            return message
    except (
        EOFError,
        OSError,
    ):  # a dead child ends the pipe: EOFError, or BrokenPipeError on Windows
        return None
    return None
