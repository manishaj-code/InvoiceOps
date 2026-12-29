# Groq language model

Approved by the user on 2026-12-23: Groq supports the AI Assistant for typed questions, invoice files and bank statements. It applies when the AWS pipeline is off. With `AWS_LIVE=yes`, Bedrock is used instead.

## Status
| Session | Scope | State |
|---|---|---|
| 15A | Groq client and configuration; typed questions read by Groq | Done |
| 15B | Invoice files: Groq turns the locally read text into invoice fields | Not started |
| 15C | Bank statements: Groq proposes the column mapping when the headers are unclear | Not started |

## Data sent to Groq
- 15A: the typed question, up to six earlier turns of the conversation (which can contain names, numbers and amounts shown on screen), counts and labels of the current upload, and the list of supported requests. No file and no database record.
- 15B will send the text read from each uploaded invoice. 15C will send statement headers and a few sample rows.
- Groq's published data policy (checked 2026-12-23): inputs and outputs are not retained by default, may be logged up to 30 days for reliability or abuse, and are stored in the US. Zero Data Retention can be enabled in the Groq console. The page does not say whether inputs are used for training; check the Groq terms before using real customer data.

## Behaviour
- The model only picks one of the offered intents and copies parameters from the question; the backend checks both again. Figures are calculated by the application.
- If Groq fails (key, rate limit, timeout, unusable reply), the built-in rules answer and the screen says so.
- The screen states who reads the question.
- Configuration: docs/25. Free-plan rate limits are low (about 10 requests and 8,000 tokens per minute for `openai/gpt-oss-120b`; check the Groq console), so a busy chat falls back to the rules.

## Rules for 15B and 15C
- 15B reuses the existing normalization prompt and grounding: a value that is not printed in the document is dropped. To recover fields the local reader missed, the page text lines must be offered as citable sources. A new field source (`FieldSource.GROQ`) needs an additive migration; applying it to production needs separate approval.
- 15C: the model proposes column names only; amounts and dates are still parsed by the existing importer, and the user confirms the mapping. PDF or image statements are not part of this and need a separate decision.

## Testing
Python `tests/test_groq.py` (no network). Test and browser runs force `LLM_PROVIDER=none`. Live check 2026-12-23: four made-up questions with the real intent list, all read correctly (260-420 ms); one is off topic and was refused.
