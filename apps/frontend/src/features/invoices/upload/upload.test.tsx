import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, renderApp, resetApp, stubApi } from '@/test-utils';
import { tokenStore } from '@/services/token';
import type { UploadResult } from '@/types/invoices';
import { checkFile } from './file-checks';
import { summarizeUploads } from './upload-summary';
import type { UploadItem } from './use-upload-queue';

/** Stands in for the network: each send is answered when the test says so. */
class FakeXhr {
  static sent: FakeXhr[] = [];
  upload: { onprogress?: (event: unknown) => void } = {};
  onload?: () => void;
  onerror?: () => void;
  onabort?: () => void;
  status = 0;
  responseText = '';
  url = '';
  headers: Record<string, string> = {};
  body?: FormData;

  open(_method: string, url: string) {
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: FormData) {
    this.body = body;
    FakeXhr.sent.push(this);
  }
  progress(loaded: number, total: number) {
    this.upload.onprogress?.({ lengthComputable: true, loaded, total });
  }
  reply(status: number, body: unknown) {
    this.status = status;
    this.responseText = JSON.stringify(body);
    this.onload?.();
  }
}

const stored = (fileName: string, extra: Partial<UploadResult> = {}) => ({
  data: [{ fileName, status: 'STORED', invoiceId: 'new-1', warnings: [], ...extra }],
});

const file = (name: string, size = 10) => new File([new Uint8Array(size)], name);

async function openUpload() {
  FakeXhr.sent = [];
  vi.stubGlobal('XMLHttpRequest', FakeXhr);
  stubApi({
    '/invoices/upload-limits': () => json(200, { data: { maxUploadMb: 1, maxFiles: 3 } }),
  });
  renderApp('/invoices/upload', ['invoice.upload', 'invoice.view']);
  return screen.findByLabelText('Choose invoice files');
}

const choose = (input: HTMLElement, files: File[]) =>
  fireEvent.change(input, { target: { files } });

const row = (name: string) => screen.getByText(name).closest('li')!;

const request = async (index: number) => {
  await waitFor(() => expect(FakeXhr.sent.length).toBeGreaterThan(index));
  return FakeXhr.sent[index];
};

afterEach(resetApp);

describe('file checks', () => {
  const limits = { maxUploadMb: 1, maxFiles: 3 };

  it('accepts the allowed types in any letter case', () => {
    expect(checkFile(file('a.PDF'), limits)).toBeNull();
    expect(checkFile(file('a.jpeg'), limits)).toBeNull();
  });

  it('refuses other types, empty files and oversize files', () => {
    expect(checkFile(file('a.txt'), limits)).toContain('Only PDF');
    expect(checkFile(file('a.pdf', 0), limits)).toContain('empty');
    expect(checkFile(file('a.pdf', 1024 * 1024 + 1), limits)).toContain('larger than 1 MB');
    expect(checkFile(file('a.pdf', 1024 * 1024), limits)).toBeNull();
  });
});

describe('upload page', () => {
  it('sends valid files one at a time with progress and a duplicate warning', async () => {
    const input = await openUpload();
    choose(input, [file('a.pdf'), file('notes.txt'), file('b.png')]);

    const first = await request(0);
    expect(first.url).toContain('/invoices/upload');
    expect(first.headers.Authorization).toBe('Bearer jwt');
    expect((first.body!.get('files[]') as File).name).toBe('a.pdf');
    expect(FakeXhr.sent).toHaveLength(1);
    expect(row('notes.txt').textContent).toContain('Not uploaded');

    first.progress(5, 10);
    await waitFor(() => expect(row('a.pdf').textContent).toContain('50%'));
    first.reply(200, stored('a.pdf'));

    const second = await request(1);
    second.reply(
      200,
      stored('b.png', {
        warnings: [
          { code: 'DUPLICATE_UPLOAD', message: 'Same file as before', matchedInvoiceId: 'old-9' },
        ],
      }),
    );

    await waitFor(() => expect(row('b.png').textContent).toContain('Same file as before'));
    expect(
      within(row('b.png'))
        .getByRole('link', { name: 'View the matching invoice' })
        .getAttribute('href'),
    ).toBe('/invoices/old-9');
    expect(within(row('a.pdf')).getByRole('link', { name: 'View invoice' })).toBeTruthy();
    expect(FakeXhr.sent).toHaveLength(2);
  });

  it('shows a server rejection and offers a retry after a failed request', async () => {
    const input = await openUpload();
    choose(input, [file('bad.pdf'), file('later.pdf')]);

    (await request(0)).reply(200, {
      data: [
        {
          fileName: 'bad.pdf',
          status: 'REJECTED',
          invoiceId: null,
          warnings: [],
          error: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Encrypted PDFs are not accepted' },
        },
      ],
    });
    (await request(1)).onerror?.();

    await waitFor(() => expect(row('later.pdf').textContent).toContain('Cannot reach'));
    expect(row('bad.pdf').textContent).toContain('Encrypted PDFs are not accepted');

    fireEvent.click(within(row('later.pdf')).getByRole('button', { name: 'Try again' }));
    (await request(2)).reply(200, stored('later.pdf'));
    await waitFor(() => expect(row('later.pdf').textContent).toContain('Uploaded'));
  });

  it('counts the queue and clears finished files but keeps failed ones', async () => {
    const input = await openUpload();
    expect(screen.queryByText('Upload queue')).toBeNull();
    choose(input, [file('ok.pdf'), file('notes.txt'), file('lost.pdf')]);

    (await request(0)).reply(200, stored('ok.pdf'));
    (await request(1)).onerror?.();
    await waitFor(() => expect(row('lost.pdf').textContent).toContain('Cannot reach'));

    expect(screen.getByRole('heading', { name: /Upload queue/ }).textContent).toContain('3 files');
    fireEvent.click(screen.getByRole('button', { name: 'Clear completed' }));

    expect(screen.queryByText('ok.pdf')).toBeNull();
    expect(screen.queryByText('notes.txt')).toBeNull();
    expect(row('lost.pdf')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Clear completed' })).toBeNull();
  });

  it('explains a failed limits request and offers a retry', async () => {
    stubApi({ '/invoices/upload-limits': () => json(500, { error: { code: 'INTERNAL', message: 'x' } }) });
    renderApp('/invoices/upload', ['invoice.upload', 'invoice.view']);

    expect(await screen.findByText('Could not load upload limits', {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    // One in the page header, one beside the retry button.
    expect(screen.getAllByRole('link', { name: 'Back to invoices' })).toHaveLength(2);
  });

  it('takes dropped files up to the batch limit', async () => {
    await openUpload();
    const zone = screen.getByText('Drop invoices here or choose files').closest('label')!;
    fireEvent.drop(zone, {
      dataTransfer: { files: ['1.pdf', '2.pdf', '3.pdf', '4.pdf'].map((name) => file(name)) },
    });

    expect((await screen.findByRole('alert')).textContent).toContain('1 were not added');
    expect(within(screen.getByRole('list', { name: 'Files' })).getAllByRole('listitem')).toHaveLength(
      3,
    );
  });

  it('ends the session when the API rejects the token', async () => {
    const input = await openUpload();
    choose(input, [file('a.pdf')]);

    (await request(0)).reply(401, { error: { code: 'UNAUTHENTICATED', message: 'Sign in again' } });

    await waitFor(() => expect(tokenStore.get()).toBeNull());
  });
});

describe('upload queue', () => {
  it('summarises the batch once every file has an outcome', async () => {
    const input = await openUpload();
    choose(input, [file('a.pdf'), file('b.pdf'), file('notes.txt')]);
    expect(screen.queryByText('Upload finished')).toBeNull();

    (await request(0)).reply(200, stored('a.pdf'));
    (await request(1)).reply(
      200,
      stored('b.pdf', {
        invoiceId: 'new-2',
        warnings: [{ code: 'DUPLICATE_UPLOAD', message: 'Same file', matchedInvoiceId: 'old-1' }],
      }),
    );

    const done = await screen.findByText('Upload finished');
    expect(done.parentElement?.textContent).toContain('1 uploaded · 1 possible duplicate · 1 rejected');
    expect(screen.getByRole('link', { name: 'View in invoices' }).getAttribute('href')).toBe(
      '/invoices',
    );
    expect(screen.getByRole('link', { name: 'Open first invoice' }).getAttribute('href')).toBe(
      '/invoices/new-1',
    );
  });

  it('lets a file that has not started be removed, and never sends it', async () => {
    const input = await openUpload();
    choose(input, [file('first.pdf'), file('second.pdf')]);
    const first = await request(0);

    fireEvent.click(screen.getByRole('button', { name: 'Remove second.pdf' }));
    expect(screen.queryByText('second.pdf')).toBeNull();
    // The file being sent has no remove button.
    expect(screen.queryByRole('button', { name: 'Remove first.pdf' })).toBeNull();

    first.reply(200, stored('first.pdf'));
    await screen.findByText('Upload finished');
    expect(FakeXhr.sent).toHaveLength(1);
  });

  it('shows the processing state of a stored invoice and keeps it up to date', async () => {
    FakeXhr.sent = [];
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    stubApi({
      '/invoices/upload-limits': () => json(200, { data: { maxUploadMb: 1, maxFiles: 3 } }),
      '/invoices/new-1/job': () => json(200, { data: { processingStatus: 'PROCESSING' } }),
    });
    renderApp('/invoices/upload', ['invoice.upload', 'invoice.view']);
    choose(await screen.findByLabelText('Choose invoice files'), [file('a.pdf')]);
    (await request(0)).reply(200, stored('a.pdf'));

    expect(await within(row('a.pdf')).findByText('Processing')).toBeTruthy();
  });
});

describe('upload summary', () => {
  const item = (state: UploadItem['state'], key = 0): UploadItem => ({ key, file: file('x.pdf'), state });

  it('is absent while a file is still waiting or uploading, and for an empty queue', () => {
    expect(summarizeUploads([])).toBeNull();
    expect(summarizeUploads([item({ phase: 'waiting' })])).toBeNull();
    expect(summarizeUploads([item({ phase: 'uploading', progress: 0.5 })])).toBeNull();
  });

  it('counts each outcome once and remembers the first stored invoice', () => {
    const stored = (invoiceId: string, warnings: UploadResult['warnings'] = []): UploadItem['state'] => ({
      phase: 'done',
      result: { fileName: 'x.pdf', status: 'STORED', invoiceId, warnings },
    });
    const summary = summarizeUploads([
      item({ phase: 'invalid', message: 'bad type' }, 1),
      item(stored('a'), 2),
      item(stored('b', [{ code: 'DUPLICATE_UPLOAD', message: 'm', matchedInvoiceId: 'z' }]), 3),
      item({ phase: 'error', message: 'offline' }, 4),
      item(
        { phase: 'done', result: { fileName: 'y', status: 'REJECTED', invoiceId: null, warnings: [] } },
        5,
      ),
    ]);
    expect(summary).toEqual({
      uploaded: 1,
      duplicates: 1,
      rejected: 2,
      failed: 1,
      firstInvoiceId: 'a',
    });
  });
});
