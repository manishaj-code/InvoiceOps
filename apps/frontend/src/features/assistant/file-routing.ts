/**
 * Sorts what the user dropped into invoices and the bank statement. Early feedback
 * only: the API re-checks every file, including its content.
 */
import type { AssistantLimits } from "@/types/assistant";
import { ACCEPTED_EXTENSIONS, checkFile } from "../invoices/upload/file-checks";

const SPREADSHEET_EXTENSIONS = ["xlsx", "xls", "ods"];

export const ASSISTANT_ACCEPT = [...ACCEPTED_EXTENSIONS, "csv"]
  .map((e) => `.${e}`)
  .join(",");

export interface Staged {
  invoices: File[];
  statement: File | null;
}

export const EMPTY_STAGED: Staged = { invoices: [], statement: null };

const extensionOf = (name: string) =>
  name.slice(name.lastIndexOf(".") + 1).toLowerCase();
const sameFile = (a: File, b: File) => a.name === b.name && a.size === b.size;

/** What the chat already holds, when files are added to it. */
export interface InChat {
  invoiceCount: number;
  statementName: string | null;
}

/** Adds files to what is already staged; says why any file was left out. */
export function stageFiles(
  staged: Staged,
  files: File[],
  limits: AssistantLimits,
  chat?: InChat,
): { staged: Staged; problems: string[] } {
  const problems: string[] = [];
  // One upload has its own limit; the whole chat has another.
  const room = limits.maxChatInvoices - (chat?.invoiceCount ?? 0);
  const invoices = [...staged.invoices];
  let statement = staged.statement;

  for (const file of files) {
    const extension = extensionOf(file.name);
    if (extension === "csv") {
      if (chat?.statementName) {
        problems.push(
          `${file.name}: this chat already has the bank statement ${chat.statementName}. Remove it from the chat first, or start a new run`,
        );
      } else if (file.size === 0) problems.push(`${file.name}: the file is empty`);
      else if (file.size > limits.maxStatementMb * 1024 * 1024) {
        problems.push(
          `${file.name}: the statement is larger than ${limits.maxStatementMb} MB`,
        );
      } else if (statement && !sameFile(statement, file)) {
        problems.push(
          `${file.name}: only one bank statement can be used per run`,
        );
      } else statement = file;
    } else if (SPREADSHEET_EXTENSIONS.includes(extension)) {
      problems.push(
        `${file.name}: Excel statements are not supported yet. Export the statement as CSV`,
      );
    } else {
      const problem = checkFile(file, {
        maxUploadMb: limits.maxInvoiceMb,
        maxFiles: limits.maxInvoices,
      });
      if (problem) problems.push(`${file.name}: ${problem}`);
      else if (!invoices.some((existing) => sameFile(existing, file))) {
        if (invoices.length >= room) {
          problems.push(
            `${file.name}: a chat holds up to ${limits.maxChatInvoices} invoices. Start a new run for more`,
          );
        } else if (invoices.length >= limits.maxInvoices) {
          problems.push(
            `${file.name}: up to ${limits.maxInvoices} invoices per run`,
          );
        } else invoices.push(file);
      }
    }
  }
  return { staged: { invoices, statement }, problems };
}
