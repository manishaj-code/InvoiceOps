-- Bank rows can be typed in by hand as well as imported from a CSV. A manual
-- statement has no file, hash or column mapping, so those become optional.
-- Additive: every existing statement is a CSV one and keeps its values.
CREATE TYPE "StatementSource" AS ENUM ('CSV', 'MANUAL');

ALTER TABLE "BankStatement"
  ADD COLUMN "source" "StatementSource" NOT NULL DEFAULT 'CSV',
  ALTER COLUMN "storageKey" DROP NOT NULL,
  ALTER COLUMN "sha256" DROP NOT NULL,
  ALTER COLUMN "columnMapping" DROP NOT NULL;

-- One manual statement per bank account of an organization.
CREATE UNIQUE INDEX "BankStatement_manual_account_key"
  ON "BankStatement"("organizationId", COALESCE("accountLabel", ''))
  WHERE "source" = 'MANUAL';
