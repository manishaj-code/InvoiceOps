-- Row-level security for the chat history table, as for every other table (the init migration
-- enabled it on the tables that existed then). The table added by
-- 20261224120000_assistant_chat_entry was created without it.
ALTER TABLE "AssistantChatEntry" ENABLE ROW LEVEL SECURITY;
