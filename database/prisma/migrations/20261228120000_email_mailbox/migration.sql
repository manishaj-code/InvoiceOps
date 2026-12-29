-- Email intake settings (phase 18A). Additive: a new enum and table; no existing table or row changes.

-- CreateEnum
CREATE TYPE "MailSecurity" AS ENUM ('TLS', 'STARTTLS');

-- CreateTable
CREATE TABLE "EmailMailbox" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'IMAP',
    "host" TEXT NOT NULL,
    "port" INTEGER NOT NULL,
    "security" "MailSecurity" NOT NULL,
    "emailAddress" TEXT NOT NULL,
    "passwordEncrypted" TEXT NOT NULL,
    "folder" TEXT NOT NULL DEFAULT 'INBOX',
    "intervalMinutes" INTEGER NOT NULL DEFAULT 15,
    "allowedSenders" TEXT[],
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "enabledAt" TIMESTAMP(3),
    "testedAt" TIMESTAMP(3),
    "lastCheckAt" TIMESTAMP(3),
    "lastSuccessAt" TIMESTAMP(3),
    "lastError" TEXT,
    "uidValidity" BIGINT,
    "lastUid" BIGINT,
    "configVersion" INTEGER NOT NULL DEFAULT 1,
    "leaseUntil" TIMESTAMP(3),
    "lockedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailMailbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmailMailbox_organizationId_key" ON "EmailMailbox"("organizationId");

-- AddForeignKey
ALTER TABLE "EmailMailbox" ADD CONSTRAINT "EmailMailbox_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Row-level security, as for every other table.
ALTER TABLE "EmailMailbox" ENABLE ROW LEVEL SECURITY;
