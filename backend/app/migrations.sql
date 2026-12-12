-- v2 (also applied at API start-up, idempotent)
ALTER TABLE users ADD COLUMN IF NOT EXISTS sms_phone TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS sms_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS sms_critical_only BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE farms ADD COLUMN IF NOT EXISTS assembly_lat DOUBLE PRECISION;
ALTER TABLE farms ADD COLUMN IF NOT EXISTS assembly_lng DOUBLE PRECISION;
CREATE TABLE IF NOT EXISTS fires (
  id TEXT PRIMARY KEY, farm_id TEXT REFERENCES farms(id) ON DELETE CASCADE, ts TIMESTAMPTZ NOT NULL DEFAULT now(),
  lat DOUBLE PRECISION NOT NULL, lng DOUBLE PRECISION NOT NULL, source TEXT NOT NULL, score REAL, active BOOLEAN NOT NULL DEFAULT TRUE);
CREATE TABLE IF NOT EXISTS finance (
  id TEXT PRIMARY KEY, farm_id TEXT REFERENCES farms(id) ON DELETE CASCADE, ts TIMESTAMPTZ NOT NULL, kind TEXT NOT NULL, category TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL, qty REAL, unit TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS souk_prices (
  id TEXT PRIMARY KEY, ts TIMESTAMPTZ NOT NULL DEFAULT now(), wilaya TEXT NOT NULL, species species NOT NULL, category TEXT NOT NULL,
  price NUMERIC(12,2) NOT NULL CHECK (price > 0), by_user TEXT REFERENCES users(id) ON DELETE SET NULL);
CREATE INDEX IF NOT EXISTS souk_recent ON souk_prices (ts DESC);
ALTER TABLE devices ADD COLUMN IF NOT EXISTS device_key TEXT;

-- measurement station (ESP32-C3 + ESP32-CAM) next to the collar models
ALTER TABLE devices DROP CONSTRAINT IF EXISTS devices_model_check;
ALTER TABLE devices ADD CONSTRAINT devices_model_check CHECK (model IN ('VP-Collar','VP-Leg','VP-Patch','VP-Station'));

-- Water-bowl scales (HX711 + ESP32). One secret per device, stored as a SHA-256 hash only.
CREATE TABLE IF NOT EXISTS scales (
  id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL,
  animal_id TEXT REFERENCES animals(id) ON DELETE SET NULL, secret_hash TEXT NOT NULL,
  simulated BOOLEAN NOT NULL DEFAULT false, firmware TEXT, last_seen TIMESTAMPTZ, last_grams REAL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS scales_owner ON scales (owner_id);
-- (scale_id, measurement_id) is the idempotency key: a resent measurement is stored once.
CREATE TABLE IF NOT EXISTS scale_readings (
  scale_id TEXT NOT NULL REFERENCES scales(id) ON DELETE CASCADE, measurement_id TEXT NOT NULL,
  ts TIMESTAMPTZ NOT NULL, received_at TIMESTAMPTZ NOT NULL DEFAULT now(), grams REAL NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('real', 'sim')), PRIMARY KEY (scale_id, measurement_id));
CREATE INDEX IF NOT EXISTS scale_readings_ts ON scale_readings (scale_id, ts DESC);

-- one station can be followed by several accounts (each with its own animal), and ear tags are unique per farm
ALTER TABLE animals DROP CONSTRAINT IF EXISTS animals_device_id_key;
ALTER TABLE animals DROP CONSTRAINT IF EXISTS animals_tag_key;
CREATE UNIQUE INDEX IF NOT EXISTS animals_farm_tag ON animals (farm_id, tag);
CREATE INDEX IF NOT EXISTS animals_device ON animals (device_id);

-- what a breeder shares with their vets: full animal file, alerts raised by the app, farm-level alerts (fire, theft)
ALTER TABLE animals ADD COLUMN IF NOT EXISTS doc JSONB;
ALTER TABLE animals ADD COLUMN IF NOT EXISTS doc_by TEXT;
ALTER TABLE alerts ADD COLUMN IF NOT EXISTS farm_id TEXT REFERENCES farms(id) ON DELETE CASCADE;
ALTER TABLE alerts ADD COLUMN IF NOT EXISTS photo TEXT;
CREATE INDEX IF NOT EXISTS alerts_farm_ts ON alerts (farm_id, ts DESC);
CREATE INDEX IF NOT EXISTS messages_thread_ts ON messages (thread_id, created_at DESC);

-- subscriptions paid by card (app/billing.py). The current plan is the paid row whose end date is not reached yet.
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE SET NULL, plan TEXT NOT NULL, amount INTEGER NOT NULL,
  live BOOLEAN NOT NULL, checkout_id TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), paid_at TIMESTAMPTZ, until TIMESTAMPTZ);
CREATE INDEX IF NOT EXISTS payments_user ON payments (user_id, created_at DESC);
