-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'ACCOUNTANT', 'APPROVER');

-- CreateEnum
CREATE TYPE "ProcessingStatus" AS ENUM ('UPLOADED', 'QUEUED', 'PROCESSING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('NOT_REVIEWED', 'NEEDS_REVIEW', 'REVIEWED');

-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'PARTIALLY_PAID', 'PAID', 'OVERPAID', 'VOID');

-- CreateEnum
CREATE TYPE "ValidationStatus" AS ENUM ('VALID', 'WARNING', 'INVALID', 'NEEDS_REVIEW');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('PENDING', 'RUNNING', 'WAITING', 'SUCCEEDED', 'FAILED', 'DEAD');

-- CreateEnum
CREATE TYPE "JobStage" AS ENUM ('STAGE_S3', 'START_TEXTRACT', 'POLL_TEXTRACT', 'NORMALIZE', 'PERSIST', 'CLEANUP');

-- CreateEnum
CREATE TYPE "DuplicateKind" AS ENUM ('EXACT_DOCUMENT', 'EXACT_INVOICE', 'POTENTIAL');

-- CreateEnum
CREATE TYPE "DuplicateDecision" AS ENUM ('PENDING', 'CONFIRMED_DUPLICATE', 'DISMISSED');

-- CreateEnum
CREATE TYPE "FieldSource" AS ENUM ('TEXTRACT', 'BEDROCK', 'MANUAL');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('BANK_TRANSFER', 'CHEQUE', 'CARD', 'CASH', 'OTHER');

-- CreateEnum
CREATE TYPE "PaymentRecordStatus" AS ENUM ('RECORDED', 'VOID');

-- CreateEnum
CREATE TYPE "MatchClass" AS ENUM ('EXACT_MATCH', 'PROBABLE_MATCH', 'PARTIAL_MATCH', 'UNMATCHED', 'AMOUNT_MISMATCH', 'POSSIBLE_DUPLICATE_PAYMENT');

-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('SUGGESTED', 'CONFIRMED', 'REJECTED', 'REVERSED');

-- CreateEnum
CREATE TYPE "TxnReconState" AS ENUM ('UNMATCHED', 'SUGGESTED', 'PARTIALLY_MATCHED', 'MATCHED');

-- CreateEnum
CREATE TYPE "ProviderMode" AS ENUM ('LIVE', 'DEMO');

-- CreateEnum
CREATE TYPE "NormalizeState" AS ENUM ('NOT_RUN', 'UNAVAILABLE', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "ApprovalAction" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED', 'RESUBMITTED', 'REOPENED');

-- CreateTable
CREATE TABLE "Organization" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "baseCurrency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "locale" TEXT NOT NULL DEFAULT 'en-US',
    "moneyScale" INTEGER NOT NULL DEFAULT 2,
    "roundingTolerance" DECIMAL(18,4) NOT NULL DEFAULT 0.01,
    "confidenceHigh" INTEGER NOT NULL DEFAULT 90,
    "confidenceLow" INTEGER NOT NULL DEFAULT 70,
    "dateToleranceDays" INTEGER NOT NULL DEFAULT 3,
    "taxRegime" TEXT NOT NULL DEFAULT 'GENERIC',
    "requireSegregation" BOOLEAN NOT NULL DEFAULT true,
    "requireLineItems" BOOLEAN NOT NULL DEFAULT false,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "failedLogins" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrganizationMember" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "role" "Role" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrganizationMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Vendor" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "address" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "gstin" TEXT,
    "taxRegNo" TEXT,
    "currency" VARCHAR(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "mergedIntoId" UUID,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Vendor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Customer" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "address" TEXT,
    "gstin" TEXT,
    "taxId" TEXT,
    "contact" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "vendorId" UUID,
    "customerId" UUID,
    "invoiceNumber" TEXT,
    "invoiceNumberNorm" TEXT,
    "invoiceDate" DATE,
    "dueDate" DATE,
    "currency" VARCHAR(3),
    "poNumber" TEXT,
    "paymentTerms" TEXT,
    "invoiceType" TEXT,
    "taxRegime" TEXT,
    "subtotal" DECIMAL(18,2),
    "discount" DECIMAL(18,2),
    "taxableAmount" DECIMAL(18,2),
    "taxTotal" DECIMAL(18,2),
    "shipping" DECIMAL(18,2),
    "totalAmount" DECIMAL(18,2),
    "amountPaidStated" DECIMAL(18,2),
    "balanceDueStated" DECIMAL(18,2),
    "allocatedAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "processingStatus" "ProcessingStatus" NOT NULL DEFAULT 'UPLOADED',
    "reviewStatus" "ReviewStatus" NOT NULL DEFAULT 'NOT_REVIEWED',
    "approvalStatus" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "paymentStatus" "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "submittedById" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceDocument" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "storageKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "pageCount" INTEGER,
    "s3StagingKey" TEXT,
    "s3DeletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvoiceDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceExtraction" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "attempt" INTEGER NOT NULL,
    "providerMode" "ProviderMode" NOT NULL,
    "providerJobId" TEXT,
    "operation" TEXT,
    "rawResponse" JSONB,
    "rawResponseRef" TEXT,
    "pagesComplete" BOOLEAN NOT NULL DEFAULT false,
    "pageCount" INTEGER,
    "warnings" JSONB,
    "normalizeState" "NormalizeState" NOT NULL DEFAULT 'NOT_RUN',
    "bedrockModelId" TEXT,
    "bedrockRegion" TEXT,
    "promptVersion" TEXT,
    "normalizedJson" JSONB,
    "normalizeMeta" JSONB,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvoiceExtraction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceField" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "extractionId" UUID,
    "fieldKey" TEXT NOT NULL,
    "group" TEXT NOT NULL,
    "rawText" TEXT,
    "extractedValue" TEXT,
    "normalizedValue" TEXT,
    "currentValue" TEXT,
    "source" "FieldSource" NOT NULL,
    "confidence" DECIMAL(5,2),
    "page" INTEGER,
    "bbox" JSONB,
    "polygon" JSONB,
    "evidence" JSONB,
    "transformation" TEXT,
    "reviewRequired" BOOLEAN NOT NULL DEFAULT false,
    "correctedById" UUID,
    "correctedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InvoiceField_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FieldCorrection" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "fieldId" UUID NOT NULL,
    "previousValue" TEXT,
    "newValue" TEXT,
    "reason" TEXT,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FieldCorrection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceLineItem" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "lineNo" INTEGER NOT NULL,
    "description" TEXT,
    "quantity" DECIMAL(18,4),
    "unit" TEXT,
    "unitPrice" DECIMAL(18,4),
    "discount" DECIMAL(18,2),
    "taxRate" DECIMAL(9,4),
    "taxAmount" DECIMAL(18,2),
    "lineTotal" DECIMAL(18,2),
    "page" INTEGER,
    "bbox" JSONB,
    "confidence" DECIMAL(5,2),
    "cells" JSONB,
    "source" "FieldSource" NOT NULL DEFAULT 'TEXTRACT',
    "reviewRequired" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "InvoiceLineItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceTax" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "label" TEXT,
    "rate" DECIMAL(9,4),
    "amount" DECIMAL(18,2),
    "page" INTEGER,
    "bbox" JSONB,
    "confidence" DECIMAL(5,2),

    CONSTRAINT "InvoiceTax_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceValidation" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "status" "ValidationStatus" NOT NULL,
    "results" JSONB NOT NULL,
    "runAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvoiceValidation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DuplicateDetection" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "matchedInvoiceId" UUID NOT NULL,
    "kind" "DuplicateKind" NOT NULL,
    "score" DECIMAL(5,4) NOT NULL,
    "reasons" JSONB NOT NULL,
    "decision" "DuplicateDecision" NOT NULL DEFAULT 'PENDING',
    "decidedById" UUID,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DuplicateDetection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Approval" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "action" "ApprovalAction" NOT NULL,
    "userId" UUID NOT NULL,
    "comment" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Approval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceAdjustment" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "reason" TEXT NOT NULL,
    "approvedById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvoiceAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "paymentNumber" TEXT NOT NULL,
    "vendorId" UUID,
    "paymentDate" DATE NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "reference" TEXT,
    "method" "PaymentMethod" NOT NULL DEFAULT 'BANK_TRANSFER',
    "bankTxnRef" TEXT,
    "status" "PaymentRecordStatus" NOT NULL DEFAULT 'RECORDED',
    "notes" TEXT,
    "createdById" UUID NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAllocation" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "isOverpaymentCredit" BOOLEAN NOT NULL DEFAULT false,
    "idempotencyKey" TEXT,
    "createdById" UUID NOT NULL,
    "reversedAt" TIMESTAMP(3),
    "reversedById" UUID,
    "reversalReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankStatement" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "fileName" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "sha256" TEXT NOT NULL,
    "accountLabel" TEXT,
    "currency" VARCHAR(3),
    "columnMapping" JSONB NOT NULL,
    "rowCount" INTEGER NOT NULL DEFAULT 0,
    "importedRows" INTEGER NOT NULL DEFAULT 0,
    "skippedRows" INTEGER NOT NULL DEFAULT 0,
    "importErrors" JSONB,
    "importedById" UUID NOT NULL,
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankStatement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankTransaction" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "statementId" UUID NOT NULL,
    "externalTxnId" TEXT,
    "rowFingerprint" TEXT NOT NULL,
    "rowNumber" INTEGER NOT NULL,
    "txnDate" DATE NOT NULL,
    "description" TEXT,
    "reference" TEXT,
    "debit" DECIMAL(18,2),
    "credit" DECIMAL(18,2),
    "signedAmount" DECIMAL(18,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "rawRow" JSONB NOT NULL,
    "reconState" "TxnReconState" NOT NULL DEFAULT 'UNMATCHED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Reconciliation" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "statementId" UUID NOT NULL,
    "params" JSONB NOT NULL,
    "summary" JSONB,
    "runById" UUID NOT NULL,
    "runAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Reconciliation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReconciliationMatch" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "reconciliationId" UUID,
    "bankTransactionId" UUID NOT NULL,
    "paymentId" UUID,
    "status" "MatchStatus" NOT NULL DEFAULT 'SUGGESTED',
    "matchClass" "MatchClass" NOT NULL,
    "score" DECIMAL(5,2) NOT NULL,
    "reasons" JSONB NOT NULL,
    "matchedAmount" DECIMAL(18,2),
    "notes" TEXT,
    "decidedById" UUID,
    "decidedAt" TIMESTAMP(3),
    "reversedAt" TIMESTAMP(3),
    "reversedById" UUID,
    "reversalReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReconciliationMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "actorId" UUID,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "before" JSONB,
    "after" JSONB,
    "correlationId" TEXT,
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProcessingJob" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'EXTRACT_INVOICE',
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "status" "JobStatus" NOT NULL DEFAULT 'PENDING',
    "stage" "JobStage" NOT NULL DEFAULT 'STAGE_S3',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "nextRunAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMP(3),
    "lockedBy" TEXT,
    "providerJobId" TEXT,
    "providerMode" "ProviderMode",
    "jobToken" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3),
    "deadlineAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProcessingJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "OrganizationMember_organizationId_idx" ON "OrganizationMember"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "OrganizationMember_userId_organizationId_key" ON "OrganizationMember"("userId", "organizationId");

-- CreateIndex
CREATE INDEX "Vendor_organizationId_normalizedName_idx" ON "Vendor"("organizationId", "normalizedName");

-- CreateIndex
CREATE INDEX "Vendor_organizationId_gstin_idx" ON "Vendor"("organizationId", "gstin");

-- CreateIndex
CREATE INDEX "Customer_organizationId_normalizedName_idx" ON "Customer"("organizationId", "normalizedName");

-- CreateIndex
CREATE INDEX "Invoice_organizationId_processingStatus_reviewStatus_approv_idx" ON "Invoice"("organizationId", "processingStatus", "reviewStatus", "approvalStatus", "paymentStatus");

-- CreateIndex
CREATE INDEX "Invoice_organizationId_vendorId_invoiceNumberNorm_idx" ON "Invoice"("organizationId", "vendorId", "invoiceNumberNorm");

-- CreateIndex
CREATE INDEX "Invoice_organizationId_createdAt_idx" ON "Invoice"("organizationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceDocument_invoiceId_key" ON "InvoiceDocument"("invoiceId");

-- CreateIndex
CREATE INDEX "InvoiceDocument_organizationId_sha256_idx" ON "InvoiceDocument"("organizationId", "sha256");

-- CreateIndex
CREATE INDEX "InvoiceExtraction_organizationId_idx" ON "InvoiceExtraction"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceExtraction_invoiceId_attempt_key" ON "InvoiceExtraction"("invoiceId", "attempt");

-- CreateIndex
CREATE INDEX "InvoiceField_organizationId_idx" ON "InvoiceField"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceField_invoiceId_fieldKey_key" ON "InvoiceField"("invoiceId", "fieldKey");

-- CreateIndex
CREATE INDEX "FieldCorrection_fieldId_idx" ON "FieldCorrection"("fieldId");

-- CreateIndex
CREATE INDEX "InvoiceLineItem_organizationId_idx" ON "InvoiceLineItem"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceLineItem_invoiceId_lineNo_key" ON "InvoiceLineItem"("invoiceId", "lineNo");

-- CreateIndex
CREATE INDEX "InvoiceTax_invoiceId_idx" ON "InvoiceTax"("invoiceId");

-- CreateIndex
CREATE INDEX "InvoiceValidation_invoiceId_runAt_idx" ON "InvoiceValidation"("invoiceId", "runAt");

-- CreateIndex
CREATE INDEX "DuplicateDetection_organizationId_decision_idx" ON "DuplicateDetection"("organizationId", "decision");

-- CreateIndex
CREATE UNIQUE INDEX "DuplicateDetection_invoiceId_matchedInvoiceId_kind_key" ON "DuplicateDetection"("invoiceId", "matchedInvoiceId", "kind");

-- CreateIndex
CREATE INDEX "Approval_organizationId_invoiceId_idx" ON "Approval"("organizationId", "invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "Approval_invoiceId_idempotencyKey_key" ON "Approval"("invoiceId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "InvoiceAdjustment_invoiceId_idx" ON "InvoiceAdjustment"("invoiceId");

-- CreateIndex
CREATE INDEX "Payment_organizationId_vendorId_idx" ON "Payment"("organizationId", "vendorId");

-- CreateIndex
CREATE INDEX "Payment_organizationId_reference_idx" ON "Payment"("organizationId", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_organizationId_paymentNumber_key" ON "Payment"("organizationId", "paymentNumber");

-- CreateIndex
CREATE INDEX "PaymentAllocation_invoiceId_idx" ON "PaymentAllocation"("invoiceId");

-- CreateIndex
CREATE INDEX "PaymentAllocation_paymentId_idx" ON "PaymentAllocation"("paymentId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAllocation_paymentId_invoiceId_idempotencyKey_key" ON "PaymentAllocation"("paymentId", "invoiceId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "BankStatement_organizationId_sha256_key" ON "BankStatement"("organizationId", "sha256");

-- CreateIndex
CREATE INDEX "BankTransaction_organizationId_reconState_idx" ON "BankTransaction"("organizationId", "reconState");

-- CreateIndex
CREATE INDEX "BankTransaction_statementId_idx" ON "BankTransaction"("statementId");

-- CreateIndex
CREATE UNIQUE INDEX "BankTransaction_organizationId_rowFingerprint_key" ON "BankTransaction"("organizationId", "rowFingerprint");

-- CreateIndex
CREATE INDEX "Reconciliation_organizationId_statementId_idx" ON "Reconciliation"("organizationId", "statementId");

-- CreateIndex
CREATE INDEX "ReconciliationMatch_organizationId_status_idx" ON "ReconciliationMatch"("organizationId", "status");

-- CreateIndex
CREATE INDEX "ReconciliationMatch_bankTransactionId_idx" ON "ReconciliationMatch"("bankTransactionId");

-- CreateIndex
CREATE INDEX "ReconciliationMatch_paymentId_idx" ON "ReconciliationMatch"("paymentId");

-- CreateIndex
CREATE INDEX "AuditLog_organizationId_entityType_entityId_idx" ON "AuditLog"("organizationId", "entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_organizationId_createdAt_idx" ON "AuditLog"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "ProcessingJob_status_nextRunAt_idx" ON "ProcessingJob"("status", "nextRunAt");

-- CreateIndex
CREATE INDEX "ProcessingJob_organizationId_idx" ON "ProcessingJob"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "ProcessingJob_invoiceId_kind_attempt_key" ON "ProcessingJob"("invoiceId", "kind", "attempt");

-- AddForeignKey
ALTER TABLE "OrganizationMember" ADD CONSTRAINT "OrganizationMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganizationMember" ADD CONSTRAINT "OrganizationMember_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Vendor" ADD CONSTRAINT "Vendor_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceDocument" ADD CONSTRAINT "InvoiceDocument_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceExtraction" ADD CONSTRAINT "InvoiceExtraction_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceField" ADD CONSTRAINT "InvoiceField_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceField" ADD CONSTRAINT "InvoiceField_extractionId_fkey" FOREIGN KEY ("extractionId") REFERENCES "InvoiceExtraction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FieldCorrection" ADD CONSTRAINT "FieldCorrection_fieldId_fkey" FOREIGN KEY ("fieldId") REFERENCES "InvoiceField"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceLineItem" ADD CONSTRAINT "InvoiceLineItem_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceTax" ADD CONSTRAINT "InvoiceTax_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceValidation" ADD CONSTRAINT "InvoiceValidation_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DuplicateDetection" ADD CONSTRAINT "DuplicateDetection_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DuplicateDetection" ADD CONSTRAINT "DuplicateDetection_matchedInvoiceId_fkey" FOREIGN KEY ("matchedInvoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Approval" ADD CONSTRAINT "Approval_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceAdjustment" ADD CONSTRAINT "InvoiceAdjustment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_vendorId_fkey" FOREIGN KEY ("vendorId") REFERENCES "Vendor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankStatement" ADD CONSTRAINT "BankStatement_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_statementId_fkey" FOREIGN KEY ("statementId") REFERENCES "BankStatement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reconciliation" ADD CONSTRAINT "Reconciliation_statementId_fkey" FOREIGN KEY ("statementId") REFERENCES "BankStatement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciliationMatch" ADD CONSTRAINT "ReconciliationMatch_reconciliationId_fkey" FOREIGN KEY ("reconciliationId") REFERENCES "Reconciliation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciliationMatch" ADD CONSTRAINT "ReconciliationMatch_bankTransactionId_fkey" FOREIGN KEY ("bankTransactionId") REFERENCES "BankTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciliationMatch" ADD CONSTRAINT "ReconciliationMatch_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcessingJob" ADD CONSTRAINT "ProcessingJob_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ──────────────────────────────────────────────────────────────────────────
-- Hand-written additions: things Prisma's schema language cannot express.
-- Object names are unqualified so the migration also applies to a test schema.
-- ──────────────────────────────────────────────────────────────────────────

-- One bank transaction per external id within an organisation.
CREATE UNIQUE INDEX "BankTransaction_org_externalTxnId_key"
  ON "BankTransaction" ("organizationId", "externalTxnId")
  WHERE "externalTxnId" IS NOT NULL;

-- At most one live (suggested or confirmed) match per transaction/payment pair.
CREATE UNIQUE INDEX "ReconciliationMatch_active_pair_key"
  ON "ReconciliationMatch" ("bankTransactionId", "paymentId")
  WHERE "status" IN ('SUGGESTED', 'CONFIRMED');

-- A GSTIN identifies one live vendor per organisation (docs/07).
CREATE UNIQUE INDEX "Vendor_org_gstin_live_key"
  ON "Vendor" ("organizationId", "gstin")
  WHERE "gstin" IS NOT NULL AND "deletedAt" IS NULL AND "mergedIntoId" IS NULL;

ALTER TABLE "PaymentAllocation"
  ADD CONSTRAINT "PaymentAllocation_amount_positive" CHECK ("amount" > 0);

-- When debit/credit columns are present, signedAmount must equal credit - debit.
ALTER TABLE "BankTransaction"
  ADD CONSTRAINT "BankTransaction_signedAmount_consistent" CHECK (
    ("debit" IS NULL AND "credit" IS NULL)
    OR "signedAmount" = COALESCE("credit", 0) - COALESCE("debit", 0)
  );

-- The audit trail is append-only.
CREATE FUNCTION "reject_audit_log_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'AuditLog is append-only (% rejected)', TG_OP;
END;
$$;

CREATE TRIGGER "AuditLog_append_only"
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION "reject_audit_log_change"();

-- Deny Supabase's REST roles (anon/authenticated) by enabling RLS with no
-- policies. The API connects as the table owner and is not affected.
-- Every later migration that creates a table must enable RLS on it too.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = current_schema()
  LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', current_schema(), t.tablename);
  END LOOP;
END;
$$;
