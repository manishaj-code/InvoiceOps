import { describe, expect, it } from 'vitest';
import { primaryAction, type ActionCapabilities, type PrimaryAction } from './primary-action';

const DOC = { fileName: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 1 };
const ALL: ActionCapabilities = { process: true, submit: true, approve: true, pay: true };
const NONE: ActionCapabilities = { process: false, submit: false, approve: false, pay: false };

type Case = [
  name: string,
  invoice: Parameters<typeof primaryAction>[0],
  can: ActionCapabilities,
  payable: boolean,
  expected: PrimaryAction | null,
];

const state = (
  processingStatus: 'UPLOADED' | 'QUEUED' | 'PROCESSING' | 'SUCCEEDED' | 'FAILED',
  reviewStatus: 'NOT_REVIEWED' | 'NEEDS_REVIEW' | 'REVIEWED',
  approvalStatus: 'PENDING' | 'APPROVED' | 'REJECTED',
  document: typeof DOC | null = DOC,
) => ({ processingStatus, reviewStatus, approvalStatus, document });

const CASES: Case[] = [
  ['failed with a document', state('FAILED', 'NOT_REVIEWED', 'PENDING'), ALL, false, 'retry'],
  ['failed without a document', state('FAILED', 'NOT_REVIEWED', 'PENDING', null), ALL, false, null],
  ['failed without process capability', state('FAILED', 'NOT_REVIEWED', 'PENDING'), NONE, false, null],
  ['uploaded', state('UPLOADED', 'NOT_REVIEWED', 'PENDING'), ALL, false, 'process'],
  ['uploaded, no capability', state('UPLOADED', 'NOT_REVIEWED', 'PENDING'), NONE, false, null],
  ['queued', state('QUEUED', 'NOT_REVIEWED', 'PENDING'), ALL, false, null],
  ['processing', state('PROCESSING', 'NOT_REVIEWED', 'PENDING'), ALL, false, null],
  ['processed, can submit', state('SUCCEEDED', 'NEEDS_REVIEW', 'PENDING'), ALL, false, 'submit'],
  [
    'processed, cannot submit, can approve',
    state('SUCCEEDED', 'NEEDS_REVIEW', 'PENDING'),
    { ...NONE, approve: true },
    false,
    'approve',
  ],
  [
    'processed, can submit only',
    state('SUCCEEDED', 'NEEDS_REVIEW', 'PENDING'),
    { ...NONE, submit: true },
    false,
    'submit',
  ],
  ['processed, view only', state('SUCCEEDED', 'NEEDS_REVIEW', 'PENDING'), NONE, false, null],
  ['rejected, can resubmit', state('SUCCEEDED', 'NEEDS_REVIEW', 'REJECTED'), ALL, false, 'submit'],
  ['submitted, can approve', state('SUCCEEDED', 'REVIEWED', 'PENDING'), ALL, false, 'approve'],
  [
    'submitted, approver',
    state('SUCCEEDED', 'REVIEWED', 'PENDING'),
    { ...NONE, approve: true },
    false,
    'approve',
  ],
  [
    'submitted, accountant',
    state('SUCCEEDED', 'REVIEWED', 'PENDING'),
    { ...NONE, submit: true },
    false,
    null,
  ],
  ['approved and payable', state('SUCCEEDED', 'REVIEWED', 'APPROVED'), ALL, true, 'record-payment'],
  ['approved, nothing owed', state('SUCCEEDED', 'REVIEWED', 'APPROVED'), ALL, false, null],
  [
    'approved and payable, cannot pay',
    state('SUCCEEDED', 'REVIEWED', 'APPROVED'),
    { ...ALL, pay: false },
    true,
    null,
  ],
];

describe('primaryAction', () => {
  it.each(CASES)('%s', (_name, invoice, can, payable, expected) => {
    expect(primaryAction(invoice, can, payable)).toBe(expected);
  });
});
