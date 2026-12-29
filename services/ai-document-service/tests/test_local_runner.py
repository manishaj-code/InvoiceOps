"""The extraction process: hard time limit, caller disconnect, crashes, busy and duplicate jobs.

These tests spawn real processes. Nothing about the process behaviour is simulated.
"""

import asyncio
import multiprocessing
import time
from collections.abc import Callable

import pytest

from app.core.errors import AppError
from app.core.limits import LocalLimits
from app.services.local_runner import LocalRunner, WorkerTarget
from tests import local_targets

pytest.importorskip("pdfplumber", reason="local extras not installed (requirements-local.txt)")

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"  # the service runs on asyncio; trio is not installed


def limits(**overrides: int) -> LocalLimits:
    values = {
        "max_pages": 10,
        "timeout_seconds": 30,
        "max_concurrency": 1,
        "max_document_bytes": 1_000_000,
        "max_image_pixels": 1_000_000,
        "render_dpi": 200,
    }
    values.update(overrides)
    return LocalLimits(**values)


async def never() -> bool:
    return False


def runner(target: WorkerTarget, **overrides: int) -> LocalRunner:
    return LocalRunner(limits(**overrides), target)


def live_children() -> list[multiprocessing.process.BaseProcess]:
    return multiprocessing.active_children()


async def run(r: LocalRunner, token: str = "job-1", disconnected: Callable[[], object] = never):  # type: ignore[no-untyped-def]
    return await r.run(b"%PDF-1.4", "application/pdf", token, disconnected)  # type: ignore[arg-type]


async def test_a_valid_answer_is_returned_and_validated() -> None:
    response = await run(runner(local_targets.fast_ok))

    assert response.engine.name == "test"
    assert live_children() == []


async def test_a_hung_extraction_is_killed_at_the_time_limit() -> None:
    started = time.monotonic()
    with pytest.raises(AppError) as raised:
        await run(runner(local_targets.hang, timeout_seconds=2))

    assert raised.value.code == "LOCAL_BUDGET_EXCEEDED"
    assert raised.value.status == 422
    assert raised.value.details == {"retryable": False}
    assert time.monotonic() - started < 15
    assert live_children() == []  # killed, not left running


async def test_a_caller_that_went_away_stops_the_extraction() -> None:
    calls = 0

    async def gone() -> bool:
        nonlocal calls
        calls += 1
        return calls > 3

    with pytest.raises(AppError) as raised:
        await run(runner(local_targets.hang), disconnected=gone)

    assert raised.value.code == "LOCAL_CLIENT_DISCONNECTED"
    assert live_children() == []


async def test_a_process_that_dies_is_a_retryable_failure_not_a_success() -> None:
    with pytest.raises(AppError) as raised:
        await run(runner(local_targets.crash))

    assert raised.value.code == "LOCAL_WORKER_FAILED"
    assert raised.value.details == {"retryable": True}


async def test_a_result_that_breaks_the_contract_is_refused() -> None:
    with pytest.raises(AppError) as raised:
        await run(runner(local_targets.breaks_contract))

    assert raised.value.code == "LOCAL_INVALID_RESULT"
    assert raised.value.details == {"retryable": False}


async def test_concurrency_is_bounded_and_the_same_job_cannot_run_twice() -> None:
    r = runner(local_targets.slow_ok)
    first = asyncio.create_task(run(r, "job-a"))
    await asyncio.sleep(0.3)  # let the first claim its place

    with pytest.raises(AppError) as same_job:
        await run(r, "job-a")
    with pytest.raises(AppError) as other_job:
        await run(r, "job-b")

    assert same_job.value.code == "LOCAL_IN_PROGRESS"
    assert other_job.value.code == "LOCAL_BUSY"
    assert other_job.value.status == 503
    assert same_job.value.details == other_job.value.details == {"retryable": True}
    assert (await first).pageCount == 1
    assert (await run(r, "job-b")).pageCount == 1  # the place is free again afterwards


async def test_a_failed_job_releases_its_place() -> None:
    r = runner(local_targets.crash)
    with pytest.raises(AppError):
        await run(r, "job-a")

    assert r._active == set()
