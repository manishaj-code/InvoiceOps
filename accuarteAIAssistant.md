Review and improve the existing AI Assistant in our InvoiceOps application to make it accurate, reliable, and intelligent when answering user questions related to our database.

**Requirements:**

1. **Database-based answers:** Understand the user's question, identify the relevant database tables and records, and retrieve the correct information before generating an answer.

2. **Accurate responses:** If the required information exists in our database, the assistant must use the actual database records and provide a clear, complete, and accurate answer.

3. **Smart question understanding:** Handle different ways of asking the same question, follow-up questions, calculations, comparisons, totals, summaries, and date-based queries intelligently.

4. **No fabricated answers:** Never guess, assume, invent numbers, or generate answers using unsupported information.

5. **When data is unavailable:** If the requested information cannot be found in our database or the AI Assistant cannot reliably determine the answer from available information, clearly inform the user that the answer cannot currently be provided. Do not guess, fabricate information, or provide misleading responses. Explain the limitation in simple language.

6. **Calculation accuracy:** All financial calculations, totals, outstanding balances, payment amounts, invoice counts, and reconciliation figures must be calculated using actual database data and reliable deterministic logic.

7. **Context awareness:** Understand the conversation history so follow-up questions refer to the correct invoices, vendors, payments, or previous results.

8. **Clear presentation:** Display answers using concise explanations, tables, KPI cards, or lists depending on the question. For overall or summary questions, provide totals and relevant breakdowns.

9. **Error handling:** If a database query fails, required information is incomplete, or results are ambiguous, communicate the exact limitation instead of presenting an incorrect answer.

10. **Security:** Respect existing authentication, user roles, organization boundaries, and data permissions. Never expose records that the current user is not authorized to access.

**Important instructions:**
- First inspect the existing AI Assistant implementation, database schema, services, APIs, and query-handling logic.
- Identify why inaccurate, incomplete, or generic answers are being generated.
- Improve the existing implementation rather than creating an unnecessary duplicate system.
- Keep database retrieval, business calculations, and AI-generated explanations separate.
- Include appropriate validation, error handling, and tests for different question types.
- Do not hardcode sample answers or financial figures.

**Expected result:**

Our AI Assistant should behave like an intelligent finance assistant that understands user questions, retrieves relevant information from our actual database, performs accurate calculations, and provides clear, evidence-based answers.

If the answer is available, answer accurately. If it is unavailable, explain why clearly. **Never hallucinate or mislead the user.**