# Development checklist

The rules live in `CLAUDE.md` and `docs/plan/00-conventions-and-contracts.md`; this is the short list
to run before committing.

- [ ] Contracts respected (routes, types, field keys, enums), or contracts and referencing docs updated
- [ ] Existing utilities reused (`Money`, `AppException`, `ok()/paginated()`, frontend `api`)
- [ ] Queries org-scoped; mutations write an audit row; money never uses floats
- [ ] Input validated; errors classified; no secrets or document content logged
- [ ] Every visible button calls a working endpoint
- [ ] New tables enable RLS in their migration
- [ ] `npm run gen:enums` after Prisma enum changes
- [ ] `npm run verify` passes
- [ ] Docs, tracker and handoff updated; `.env` not staged
