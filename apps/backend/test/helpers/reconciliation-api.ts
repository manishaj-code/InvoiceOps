// Requests and response shapes shared by the reconciliation tests.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types';

export const DEMO_CSV = readFileSync(
  join(__dirname, '../../../../demo/bank/demo-bank-statement.csv'),
);

export const SPLIT_MAPPING = {
  date: 'Date',
  description: 'Description',
  reference: 'Reference',
  debit: 'Debit',
  credit: 'Credit',
  currency: 'Currency',
  dateFormat: 'YYYY-MM-DD',
};

export const csv = (...rows: string[]) =>
  Buffer.from(
    ['Date,Description,Reference,Debit,Credit,Currency', ...rows].join('\n'),
  );

export interface Match {
  id: string;
  status: string;
  matchClass: string;
  matchedAmount: string | null;
  reasons: { signal: string; matched: boolean }[];
  payment: { id: string; unmatchedAmount: string };
}

export interface Txn {
  id: string;
  description: string;
  reconState: string;
  signedAmount: string;
  unmatchedAmount: string;
  creditForReview: boolean;
  matches: Match[];
}

export interface Statement {
  id: string;
  importedRows: number;
  skippedRows: number;
  summary: {
    byClass: Record<string, number>;
    byState: Record<string, number>;
    creditsForReview: number;
  };
  transactions: Txn[];
}

export function reconciliationApi(
  app: () => INestApplication<App>,
  token: () => string,
) {
  const send = (path: string, as = token()) =>
    request(app().getHttpServer()).post(`/api${path}`).set('Authorization', as);
  const get = (path: string, as = token()) =>
    request(app().getHttpServer()).get(`/api${path}`).set('Authorization', as);

  const upload = (
    file: Buffer,
    { mapping = SPLIT_MAPPING as object, name = 'statement.csv', as = token() },
  ) =>
    send('/reconciliation/upload', as)
      .field('columnMapping', JSON.stringify(mapping))
      .attach('file', file, name);

  const imported = async (file: Buffer) =>
    ((await upload(file, {}).expect(201)).body as { data: Statement }).data;

  const statement = async (id: string) =>
    (
      (await get(`/reconciliation/${id}`).expect(200)).body as {
        data: Statement;
      }
    ).data;

  const run = async (id: string) => {
    await send(`/reconciliation/${id}/run`).expect(200);
    return statement(id);
  };

  return { send, get, upload, imported, statement, run };
}

export const rowNamed = (statement: Statement, text: string) =>
  statement.transactions.find((t) => t.description.includes(text))!;
