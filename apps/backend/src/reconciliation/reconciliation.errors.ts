import { AppException } from '../common/exceptions/app.exception';

export const statementNotFound = () =>
  new AppException('NOT_FOUND', 'Bank statement not found');
export const transactionNotFound = () =>
  new AppException('NOT_FOUND', 'Bank transaction not found');
export const matchNotFound = () =>
  new AppException('NOT_FOUND', 'Match not found');
