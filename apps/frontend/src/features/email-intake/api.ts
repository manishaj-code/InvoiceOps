import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invoiceKeys } from '@/features/invoices/api';
import { api } from '@/services/api';
import type { CheckNowResult, EmailMessageView, EmailSettingsView } from '@/types/email';
import type { EmailMessageStatus } from '@/types/enums';
import type { MailSettingsBody } from './schema';

const BASE = '/organization/email-intake';
const SETTINGS_KEY = ['email-intake', 'settings'];
const MESSAGES_KEY = ['email-intake', 'messages'];

export const EMAIL_PAGE_SIZE = 20;

/** `enabled` false: the caller may not read the settings, so nothing is requested. */
export const useEmailSettings = (enabled = true) =>
  useQuery({
    enabled,
    queryKey: SETTINGS_KEY,
    queryFn: ({ signal }) => api.get<EmailSettingsView>(BASE, { signal }),
  });

/**
 * Every settings action returns the new view. A refused one can still change it (a failed
 * connection records the reason), so the view is read again either way.
 */
function useSettingsMutation<TValues, TResult extends EmailSettingsView>(
  send: (values: TValues) => Promise<TResult>,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSettled: () => client.invalidateQueries({ queryKey: SETTINGS_KEY }),
  });
}

export const useSaveEmailSettings = () =>
  useSettingsMutation((body: MailSettingsBody) => api.put<EmailSettingsView>(BASE, body));

export const useTestConnection = () =>
  useSettingsMutation(() => api.post<EmailSettingsView>(`${BASE}/test`));

export const useSetIntakeEnabled = () =>
  useSettingsMutation((enabled: boolean) =>
    api.post<EmailSettingsView>(`${BASE}/enabled`, { enabled }),
  );

export const useDisconnectMailbox = () =>
  useSettingsMutation(() => api.delete<EmailSettingsView>(BASE));

/** Imports can add emails and invoices. */
function useRefreshImports() {
  const client = useQueryClient();
  return () =>
    Promise.all(
      [MESSAGES_KEY, invoiceKeys.all, ['dashboard']].map((queryKey) =>
        client.invalidateQueries({ queryKey }),
      ),
    );
}

export function useCheckNow() {
  const client = useQueryClient();
  const refreshImports = useRefreshImports();
  return useMutation({
    mutationFn: () => api.post<CheckNowResult>(`${BASE}/check`),
    onSettled: () =>
      Promise.all([client.invalidateQueries({ queryKey: SETTINGS_KEY }), refreshImports()]),
  });
}

export const useEmailMessages = (status: EmailMessageStatus, page: number) =>
  useQuery({
    queryKey: [...MESSAGES_KEY, status, page],
    queryFn: ({ signal }) =>
      api.getPage<EmailMessageView>('/email-intake/messages', {
        query: { status, page, pageSize: EMAIL_PAGE_SIZE },
        signal,
      }),
    placeholderData: keepPreviousData,
  });

export type MessageAction = 'release' | 'reject' | 'retry';

export function useMessageAction() {
  const refreshImports = useRefreshImports();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: MessageAction }) =>
      api.post<EmailMessageView>(`/email-intake/messages/${id}/${action}`),
    onSettled: refreshImports,
  });
}
