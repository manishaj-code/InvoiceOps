/**
 * Early feedback only: the API re-checks everything, including file content.
 */
import { z } from 'zod';
import type { UploadLimits } from '@/types/invoices';

export const ACCEPTED_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png'] as const;
export const ACCEPT_ATTRIBUTE = ACCEPTED_EXTENSIONS.map((extension) => `.${extension}`).join(',');

const fileSchema = (maxUploadMb: number) =>
  z.object({
    name: z
      .string()
      .refine(
        (name) =>
          (ACCEPTED_EXTENSIONS as readonly string[]).includes(
            name.slice(name.lastIndexOf('.') + 1).toLowerCase(),
          ),
        'Only PDF, JPG, JPEG and PNG files are accepted',
      ),
    size: z
      .number()
      .positive('The file is empty')
      .max(maxUploadMb * 1024 * 1024, `The file is larger than ${maxUploadMb} MB`),
  });

/** The reason the file cannot be uploaded, or null. */
export function checkFile(file: File, { maxUploadMb }: UploadLimits): string | null {
  const result = fileSchema(maxUploadMb).safeParse({ name: file.name, size: file.size });
  return result.success ? null : result.error.issues[0].message;
}

/** "1.4 MB" style size for the queue; whole bytes below 1 KB. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
