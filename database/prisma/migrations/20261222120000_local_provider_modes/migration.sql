-- Non-AWS processing mode (docs/31). Additive: two enum values, no table or column change,
-- no existing row is touched. LOCAL identifies an extraction done by the in-memory local
-- pipeline; LOCAL_OCR identifies fields that pipeline read (never labelled TEXTRACT).
-- PostgreSQL cannot drop an enum value later, and a new value cannot be used in the
-- transaction that adds it (nothing in this migration uses either).

-- AlterEnum
ALTER TYPE "ProviderMode" ADD VALUE 'LOCAL';

-- AlterEnum
ALTER TYPE "FieldSource" ADD VALUE 'LOCAL_OCR';
