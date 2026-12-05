-- The fifth part, Flights (docs/status.md): its readings beside the other four's. A sample taken
-- before it was checked holds 'unknown' and no answer; the page never reads those, since the part
-- is checked from its own first tick on (meta 'start:flights').

ALTER TABLE samples ADD COLUMN flights TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE samples ADD COLUMN flights_code INTEGER NOT NULL DEFAULT 0;  -- HTTP status; 0: no answer
ALTER TABLE samples ADD COLUMN flights_made INTEGER;                     -- latest.json's generated_at
ALTER TABLE samples ADD COLUMN flights_allow INTEGER NOT NULL DEFAULT 0;
