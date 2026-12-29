-- Chat history: one row per question to the assistant, with the cards it answered with.
-- Additive: a new table and its index; no existing table or row is changed.

-- CreateTable
CREATE TABLE "AssistantChatEntry" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "question" TEXT NOT NULL,
    "cards" JSONB NOT NULL,
    "interpreter" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantChatEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AssistantChatEntry_organizationId_userId_createdAt_idx" ON "AssistantChatEntry"("organizationId", "userId", "createdAt");

-- AddForeignKey
ALTER TABLE "AssistantChatEntry" ADD CONSTRAINT "AssistantChatEntry_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantChatEntry" ADD CONSTRAINT "AssistantChatEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
