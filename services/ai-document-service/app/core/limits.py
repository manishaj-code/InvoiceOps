"""Limits of the local (AWS_LIVE=no) pipeline, handed unchanged to the extraction process."""

from dataclasses import dataclass

from app.core.config import Settings


@dataclass(frozen=True)
class LocalLimits:
    max_pages: int
    timeout_seconds: int
    max_concurrency: int
    max_document_bytes: int
    max_image_pixels: int
    render_dpi: int

    @classmethod
    def from_settings(cls, settings: Settings) -> "LocalLimits":
        return cls(
            max_pages=settings.local_max_pages,
            timeout_seconds=settings.local_extract_timeout_seconds,
            max_concurrency=settings.local_max_concurrency,
            max_document_bytes=settings.local_max_document_bytes,
            max_image_pixels=settings.local_max_image_pixels,
            render_dpi=settings.local_render_dpi,
        )
