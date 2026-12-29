-- A retried "record payment" request returns the first payment instead of
-- recording the money twice. Additive: existing rows keep a null key.
ALTER TABLE "Payment" ADD COLUMN "idempotencyKey" TEXT;

CREATE UNIQUE INDEX "Payment_organizationId_idempotencyKey_key"
  ON "Payment"("organizationId", "idempotencyKey");
