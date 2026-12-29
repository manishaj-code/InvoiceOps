-- "Mark as reviewed": a person confirms the reading of an extracted field as it stands.
-- Additive: two nullable columns, no existing row is changed. reviewedAt/reviewedById record
-- who confirmed it and when; the value, its confidence and its source are left untouched.

-- AlterTable
ALTER TABLE "InvoiceField" ADD COLUMN "reviewedAt" TIMESTAMP(3),
ADD COLUMN "reviewedById" UUID;
