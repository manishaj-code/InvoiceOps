import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/services/api';
import type { ExportFormat, ReportInfo, ReportPreview } from '@/types/reports';
import { saveFile } from '@/utils/save-file';

export const REPORT_PAGE_SIZE = 25;

export const useReportCatalog = () =>
  useQuery({
    queryKey: ['reports', 'catalog'] as const,
    queryFn: ({ signal }) => api.get<ReportInfo[]>('/reports', { signal }),
  });

export const useReportPreview = (
  type: string,
  filters: Record<string, string>,
  page: number,
  enabled: boolean,
) =>
  useQuery({
    queryKey: ['reports', 'preview', type, filters, page] as const,
    queryFn: ({ signal }) =>
      api.getWithMeta<ReportPreview>(`/reports/${type}`, {
        query: { ...filters, page, pageSize: REPORT_PAGE_SIZE },
        signal,
      }),
    enabled,
    // Another page of the same report keeps the table; another report must not.
    placeholderData: (previous, query) =>
      query?.queryKey[2] === type ? previous : undefined,
    // Reports are read from the live records each time they are opened.
    staleTime: 0,
  });

/** A download is audited by the server, so it only happens on request. */
export const useReportExport = (type: string, filters: Record<string, string>) =>
  useMutation({
    mutationFn: async (format: ExportFormat) => {
      const file = await api.getFile(`/reports/${type}`, { query: { ...filters, format } });
      saveFile(file.blob, file.fileName ?? `${type}-report.${format}`);
    },
    onError: (error: Error) => toast.error(error.message),
  });
