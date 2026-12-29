import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import type { UploadLimits, UploadResult } from '@/types/invoices';
import { invoiceKeys, uploadInvoice } from '../api';
import { checkFile } from './file-checks';

export type UploadState =
  | { phase: 'invalid'; message: string }
  | { phase: 'waiting' }
  | { phase: 'uploading'; progress: number }
  | { phase: 'done'; result: UploadResult }
  | { phase: 'error'; message: string };

export interface UploadItem {
  key: number;
  file: File;
  state: UploadState;
}

/** Files are sent one at a time, in the order chosen. */
export function useUploadQueue(limits: UploadLimits) {
  const queryClient = useQueryClient();
  const [items, setItems] = useState<UploadItem[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const nextKey = useRef(0);
  const chain = useRef(Promise.resolve());
  // Files taken off the list before their turn; the sender skips them.
  const removed = useRef(new Set<number>());

  const update = useCallback((key: number, state: UploadState) => {
    setItems((current) => current.map((item) => (item.key === key ? { ...item, state } : item)));
  }, []);

  const send = useCallback(
    (key: number, file: File) => {
      update(key, { phase: 'waiting' });
      chain.current = chain.current.then(async () => {
        if (removed.current.has(key)) return;
        update(key, { phase: 'uploading', progress: 0 });
        try {
          const result = await uploadInvoice(file, (progress) =>
            update(key, { phase: 'uploading', progress }),
          );
          update(key, { phase: 'done', result });
          void queryClient.invalidateQueries({ queryKey: invoiceKeys.all });
        } catch (error) {
          update(key, { phase: 'error', message: (error as Error).message });
        }
      });
    },
    [queryClient, update],
  );

  const add = useCallback(
    (files: File[]) => {
      const accepted = files.slice(0, limits.maxFiles);
      setNotice(
        files.length > accepted.length
          ? `Up to ${limits.maxFiles} files at a time: ${files.length - accepted.length} were not added.`
          : null,
      );
      const added = accepted.map((file): UploadItem => {
        const problem = checkFile(file, limits);
        return {
          key: nextKey.current++,
          file,
          state: problem ? { phase: 'invalid', message: problem } : { phase: 'waiting' },
        };
      });
      setItems((current) => [...current, ...added]);
      for (const item of added) {
        if (item.state.phase === 'waiting') send(item.key, item.file);
      }
    },
    [limits, send],
  );

  /** Only a file that has not started can be taken off the list. */
  const remove = useCallback((key: number) => {
    removed.current.add(key);
    setItems((current) =>
      current.filter((item) => item.key !== key || item.state.phase === 'uploading'),
    );
  }, []);

  /** Drops finished and rejected files; waiting, uploading and failed (retryable) ones stay. */
  const clearFinished = useCallback(() => {
    setItems((current) =>
      current.filter((item) => item.state.phase !== 'done' && item.state.phase !== 'invalid'),
    );
  }, []);

  return { items, notice, add, remove, clearFinished, retry: (item: UploadItem) => send(item.key, item.file) };
}
