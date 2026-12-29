import { AppException } from '../../common/exceptions/app.exception';

/** The invoice's version moved on after the person opened it (optimistic locking). */
export const staleInvoice = () =>
  new AppException(
    'CONFLICT',
    'The invoice changed since it was opened. Reload it and try again',
  );
