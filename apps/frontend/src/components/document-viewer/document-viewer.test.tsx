import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentViewer } from './DocumentViewer';
import type { HighlightBox } from './HighlightLayer';

// pdf.js needs a real canvas and worker, so its loader is replaced here.
const render_ = vi.fn(() => ({ promise: Promise.resolve(), cancel: vi.fn() }));
const getPage = vi.fn(() =>
  Promise.resolve({
    getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
    render: render_,
  }),
);
vi.mock('./pdf', () => ({
  loadPdf: () => ({ promise: Promise.resolve({ numPages: 2, getPage }), destroy: vi.fn() }),
}));

const pdf = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
// jsdom's Blob lacks this standard method.
pdf.arrayBuffer = () => Promise.resolve(new ArrayBuffer(8));
const box = (page: number, label: string, active: boolean): HighlightBox => ({
  page,
  label,
  active,
  bbox: { left: 0.5, top: 0.25, width: 0.25, height: 0.1 },
});

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:test');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.clearAllMocks());

describe('DocumentViewer', () => {
  it('pages through a PDF and zooms relative to the panel width', async () => {
    render(<DocumentViewer blob={pdf} mimeType="application/pdf" fileName="a.pdf" />);

    expect(await screen.findByText('1 / 2')).toBeDefined();
    const previous = screen.getByRole<HTMLButtonElement>('button', { name: 'Previous page' });
    expect(previous.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByText('2 / 2')).toBeDefined();
    await vi.waitFor(() => expect(getPage).toHaveBeenLastCalledWith(2));

    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(screen.getByText('125%')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Fit to width' }));
    expect(screen.getByText('100%')).toBeDefined();
  });

  it('turns to the page of the selected source and outlines it there', async () => {
    render(
      <DocumentViewer
        blob={pdf}
        mimeType="application/pdf"
        fileName="a.pdf"
        highlights={[box(2, 'Invoice number', true), box(1, 'Total', false)]}
      />,
    );

    expect(await screen.findByText('2 / 2')).toBeDefined();
    const active = await screen.findByRole('img', { name: 'Source of Invoice number' });
    // Default panel width 640 → page height 853.3.
    expect(active.style.left).toBe('320px');
    expect(active.style.width).toBe('160px');
    expect(screen.queryByRole('img', { name: 'Source of Total' })).toBeNull();
  });

  it('shows an image as one page with the same overlay', async () => {
    render(
      <DocumentViewer
        blob={new Blob(['x'], { type: 'image/png' })}
        mimeType="image/png"
        fileName="scan.png"
        highlights={[box(1, 'Total', false)]}
      />,
    );
    const image = screen.getByRole('img', { name: 'scan.png' });
    Object.defineProperty(image, 'naturalWidth', { value: 100 });
    Object.defineProperty(image, 'naturalHeight', { value: 200 });
    fireEvent.load(image);

    const outline = await screen.findByRole('img', { name: 'Source of Total' });
    expect(outline.style.top).toBe('320px');
    expect(screen.getByText('1 / 1')).toBeDefined();
  });

  it('draws nothing for a field without a source location', async () => {
    render(
      <DocumentViewer
        blob={pdf}
        mimeType="application/pdf"
        fileName="a.pdf"
        highlights={[{ page: 1, label: 'PO number', active: true, bbox: null }]}
      />,
    );
    await screen.findByText('1 / 2');
    expect(screen.queryByRole('img', { name: 'Source of PO number' })).toBeNull();
  });
});
