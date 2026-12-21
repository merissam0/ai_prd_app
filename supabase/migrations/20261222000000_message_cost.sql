-- The cost OpenRouter reported for one reply, in US dollars (assistant messages only; null when it reported none).
-- Run this BEFORE the code that writes the column: every saved reply now includes it.
alter table public.messages
  add column cost_usd numeric(12, 6) check (cost_usd >= 0);

-- Ask the API to reload its cached table layout so the new column is usable right away.
notify pgrst, 'reload schema';
