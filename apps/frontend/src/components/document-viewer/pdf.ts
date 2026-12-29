/**
 * The only module that imports pdf.js. The legacy build also runs in browsers
 * that lack the newest language features.
 */
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = workerUrl;

/** Served and bundled by pdfjs-assets.ts; scans need the image decoders. */
const ASSETS = `${import.meta.env.BASE_URL}pdfjs/`;

export function loadPdf(data: ArrayBuffer) {
  return getDocument({
    data,
    wasmUrl: `${ASSETS}wasm/`,
    cMapUrl: `${ASSETS}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${ASSETS}standard_fonts/`,
  });
}
