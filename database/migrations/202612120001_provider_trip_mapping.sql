BEGIN;

ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS provider_trip_id text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_trips_provider_trip_id
  ON trips(provider_trip_id)
  WHERE provider_trip_id IS NOT NULL;

COMMIT;
