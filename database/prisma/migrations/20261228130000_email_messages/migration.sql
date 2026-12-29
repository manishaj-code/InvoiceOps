-- Email intake records (phase 18B). Additive: new enums, two new tables and one column
-- with a default on "Invoice"; no existing row changes meaning.

-- CreateEnum
CREATE TYPE "InvoiceSource" AS ENUM ('MANUAL', 'EMAIL');
CREATE TYPE "EmailMessageStatus" AS ENUM ('PENDING', 'IMPORTED', 'HELD', 'FAILED', 'REJECTED', 'IGNORED');
CREATE TYPE "EmailAttachmentStatus" AS ENUM ('PENDING', 'STORED', 'IMPORTED', 'IGNORED', 'FAILED');

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN "source" "InvoiceSource" NOT NULL DEFAULT 'MANUAL';

-- CreateTable
CREATE TABLE "EmailMessage" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "messageKey" TEXT NOT NULL,
    "messageId" TEXT,
    "uid" BIGINT NOT NULL,
    "uidValidity" BIGINT NOT NULL,
    "sender" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "dmarcFailed" BOOLEAN NOT NULL DEFAULT false,
    "status" "EmailMessageStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextRetryAt" TIMESTAMP(3),
    "decidedById" UUID,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailAttachment" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "emailMessageId" UUID NOT NULL,
    "partId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT,
    "storageKey" TEXT,
    "status" "EmailAttachmentStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "invoiceId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmailMessage_organizationId_messageKey_key" ON "EmailMessage"("organizationId", "messageKey");
CREATE INDEX "EmailMessage_organizationId_status_receivedAt_idx" ON "EmailMessage"("organizationId", "status", "receivedAt");
CREATE UNIQUE INDEX "EmailAttachment_invoiceId_key" ON "EmailAttachment"("invoiceId");
CREATE INDEX "EmailAttachment_organizationId_emailMessageId_idx" ON "EmailAttachment"("organizationId", "emailMessageId");

-- AddForeignKey
ALTER TABLE "EmailMessage" ADD CONSTRAINT "EmailMessage_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EmailAttachment" ADD CONSTRAINT "EmailAttachment_emailMessageId_fkey" FOREIGN KEY ("emailMessageId") REFERENCES "EmailMessage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EmailAttachment" ADD CONSTRAINT "EmailAttachment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Row-level security, as for every other table.
ALTER TABLE "EmailMessage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmailAttachment" ENABLE ROW LEVEL SECURITY;
