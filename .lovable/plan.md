## Goal
Wire up a read-only Supabase client using the URL + anon key you provided, then query the database and report tables with row counts. No schema changes.

## Steps

1. **Add env vars** to `.env` (and `.env.example` placeholder):
   - `VITE_SUPABASE_URL=https://isgqppuuuhyalahhfauk.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY=<anon key>`
   - Server-side mirrors `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` for server functions.

2. **Install** `@supabase/supabase-js` if not already present.

3. **Create `src/integrations/supabase/client.ts`** — browser client using the publishable/anon key (RLS applies, read-only in practice since we won't write).

4. **List tables via a server function** (`src/lib/db-inspect.functions.ts`):
   - Query `information_schema.tables` for `table_schema = 'public'` to enumerate tables.
   - For each, run `SELECT count(*)` to get row counts.
   - Note: this uses the anon key, so RLS will hide tables/rows the anon role can't read. Counts shown reflect what's reachable via the Data API with the anon key — not necessarily true totals.

5. **Render the result** on the `/` landing page below the existing title/subtitle, in a simple table (name + row count). Kept minimal, no styling beyond plain text.

6. **Report back** in chat with the list of tables and counts (or note any RLS-restricted ones returning 0/errors).

## Notes / caveats

- **No service role key** — so we cannot bypass RLS. If many tables return 0 rows or errors, that means anon doesn't have SELECT on them, not that they're empty. If you want true counts, you'd need to also paste the service role key (stored as a server secret, never shipped to the browser).
- **No schema changes** — strictly SELECT queries.
- The anon key is a publishable key and safe to commit in client code.

## Files to create/modify

- `.env` (new)
- `src/integrations/supabase/client.ts` (new)
- `src/lib/db-inspect.functions.ts` (new) — server fn listing tables + counts
- `src/routes/index.tsx` (edit) — render the table list below subtitle

Ready to implement?
