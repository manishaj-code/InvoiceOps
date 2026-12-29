import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/services/api';
import type { Member, OrganizationSettings } from '@/types/settings';
import type { CreateUserValues, UpdateUserValues } from './schemas';

export const USERS_PAGE_SIZE = 25;
const ME_KEY = ['auth', 'me'];

export const useMembers = (page: number, q: string) =>
  useQuery({
    queryKey: ['users', page, q],
    queryFn: ({ signal }) =>
      api.getPage<Member>('/users', {
        query: { page, pageSize: USERS_PAGE_SIZE, q, sort: 'name:asc' },
        signal,
      }),
    placeholderData: keepPreviousData,
  });

function useInvalidatingMutation<TValues, TResult>(
  send: (values: TValues) => Promise<TResult>,
  keys: unknown[][],
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: () => Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey }))),
  });
}

export const useCreateUser = () =>
  useInvalidatingMutation(
    (values: CreateUserValues) => api.post<Member>('/users', values),
    [['users']],
  );

export const useUpdateUser = (id: string) =>
  useInvalidatingMutation(
    // The session profile may show the edited name.
    (values: Partial<UpdateUserValues>) => api.patch<Member>(`/users/${id}`, values),
    [['users'], ME_KEY],
  );

export const useUpdateProfile = () =>
  useInvalidatingMutation(
    (values: { name?: string; currentPassword?: string; newPassword?: string }) =>
      api.patch('/users/me', values),
    [['users'], ME_KEY],
  );

export const useOrganization = () =>
  useQuery({
    queryKey: ['organization'],
    queryFn: ({ signal }) => api.get<OrganizationSettings>('/organization', { signal }),
  });

export const useUpdateOrganization = () =>
  useInvalidatingMutation(
    (values: Partial<OrganizationSettings>) =>
      api.patch<OrganizationSettings>('/organization', values),
    // Currency, locale and thresholds are read from the profile and used by the dashboard.
    [['organization'], ME_KEY, ['dashboard']],
  );
