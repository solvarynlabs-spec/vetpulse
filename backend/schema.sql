-- VetPulse — PostgreSQL 16 + TimescaleDB schema
CREATE EXTENSION IF NOT EXISTS timescaledb;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TYPE user_role AS ENUM ('breeder', 'vet', 'admin');
CREATE TYPE species AS ENUM ('cattle', 'sheep', 'goat', 'horse', 'other');
CREATE TYPE alert_level AS ENUM ('normal', 'watch', 'critical');
CREATE TYPE data_source AS ENUM ('sim', 'real');

CREATE TABLE users (
  id            TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name          TEXT NOT NULL,
  email         CITEXT UNIQUE NOT NULL,
  phone         TEXT,
  role          user_role NOT NULL DEFAULT 'breeder',
  password_hash TEXT NOT NULL,              -- bcrypt
  verified      BOOLEAN NOT NULL DEFAULT FALSE,
  clinic        TEXT,
  wilaya        TEXT,
  push_token    TEXT,                       -- FCM / APNs
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE farms (
  id         TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  owner_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  wilaya     TEXT NOT NULL,
  commune    TEXT,
  lat        DOUBLE PRECISION NOT NULL,
  lng        DOUBLE PRECISION NOT NULL,
  area_ha    NUMERIC(10,2),
  species    species[] NOT NULL DEFAULT '{}',
  buildings  TEXT[] NOT NULL DEFAULT '{}'
);

-- vet <-> farm access (permissions)
CREATE TABLE farm_vets (
  farm_id TEXT REFERENCES farms(id) ON DELETE CASCADE,
  vet_id  TEXT REFERENCES users(id) ON DELETE CASCADE,
  can_prescribe BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (farm_id, vet_id)
);

CREATE TABLE devices (
  id               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  mac              TEXT UNIQUE NOT NULL,
  name             TEXT NOT NULL,
  model            TEXT NOT NULL CHECK (model IN ('VP-Collar','VP-Leg','VP-Patch','VP-Station')),
  firmware         TEXT NOT NULL,
  sample_rate_hz   INT NOT NULL DEFAULT 125,
  upload_every_sec INT NOT NULL DEFAULT 10,
  solar            BOOLEAN NOT NULL DEFAULT FALSE,
  last_seen        TIMESTAMPTZ,
  battery          SMALLINT
);

CREATE TABLE animals (
  id          TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  farm_id     TEXT NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
  tag         TEXT NOT NULL,
  name        TEXT NOT NULL,
  species     species NOT NULL,
  breed       TEXT NOT NULL,
  sex         CHAR(1) NOT NULL CHECK (sex IN ('F','M')),
  birth_date  DATE NOT NULL,
  weight_kg   NUMERIC(7,2),
  grp         TEXT,
  photo_url   TEXT,
  allergies   TEXT[] NOT NULL DEFAULT '{}',
  reproduction JSONB NOT NULL DEFAULT '{}',
  thresholds  JSONB,                       -- per-animal overrides set by the vet
  device_id   TEXT REFERENCES devices(id) ON DELETE SET NULL,
  archived    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE vaccinations (id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text, animal_id TEXT REFERENCES animals(id) ON DELETE CASCADE, name TEXT NOT NULL, date DATE NOT NULL, next_due DATE, vet TEXT);
CREATE TABLE treatments   (id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text, animal_id TEXT REFERENCES animals(id) ON DELETE CASCADE, drug TEXT NOT NULL, dose TEXT NOT NULL, reason TEXT, start_at TIMESTAMPTZ NOT NULL, end_at TIMESTAMPTZ, withdrawal_days INT, status TEXT NOT NULL DEFAULT 'active');
CREATE TABLE medical_events (id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text, animal_id TEXT REFERENCES animals(id) ON DELETE CASCADE, date DATE NOT NULL, title TEXT NOT NULL, notes TEXT, vet TEXT);

CREATE TABLE consultations (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text, animal_id TEXT REFERENCES animals(id) ON DELETE CASCADE, vet_id TEXT REFERENCES users(id),
  date TIMESTAMPTZ NOT NULL DEFAULT now(), reason TEXT NOT NULL, diagnosis TEXT, notes TEXT, prescriptions JSONB NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'done', remote BOOLEAN DEFAULT FALSE
);
CREATE TABLE appointments (id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text, animal_id TEXT REFERENCES animals(id) ON DELETE CASCADE, vet_id TEXT REFERENCES users(id), farm_id TEXT REFERENCES farms(id), date TIMESTAMPTZ NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'planned');
CREATE TABLE geofences (id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text, farm_id TEXT REFERENCES farms(id) ON DELETE CASCADE, name TEXT NOT NULL, lat DOUBLE PRECISION NOT NULL, lng DOUBLE PRECISION NOT NULL, radius_m INT NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE);
CREATE TABLE threads  (id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text, title TEXT, animal_id TEXT REFERENCES animals(id));
CREATE TABLE thread_members (thread_id TEXT REFERENCES threads(id) ON DELETE CASCADE, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY (thread_id, user_id));
CREATE TABLE messages (id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text, thread_id TEXT REFERENCES threads(id) ON DELETE CASCADE, sender TEXT REFERENCES users(id), body TEXT, attachment_url TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now());

CREATE TABLE alerts (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text, animal_id TEXT REFERENCES animals(id) ON DELETE CASCADE,
  ts TIMESTAMPTZ NOT NULL, level alert_level NOT NULL, param TEXT NOT NULL, value TEXT, message TEXT NOT NULL,
  evidence TEXT, action TEXT, read BOOLEAN NOT NULL DEFAULT FALSE, source data_source NOT NULL
);
CREATE INDEX alerts_animal_ts ON alerts (animal_id, ts DESC);

-- ---------- IoT time series (TimescaleDB hypertable) ----------
CREATE TABLE telemetry (
  ts          TIMESTAMPTZ NOT NULL,
  animal_id   TEXT NOT NULL REFERENCES animals(id) ON DELETE CASCADE,
  device_id   TEXT REFERENCES devices(id),
  hr          SMALLINT,
  temp_c      REAL,
  activity    SMALLINT,
  steps       INT,
  accel       REAL[3],
  gyro        REAL[3],
  pressure    REAL[4],              -- % load FL FR RL RR
  lat         DOUBLE PRECISION,
  lng         DOUBLE PRECISION,
  battery     SMALLINT,
  source      data_source NOT NULL DEFAULT 'real'   -- simulated and real data never mix in analytics
);
SELECT create_hypertable('telemetry', 'ts', chunk_time_interval => INTERVAL '1 day');
CREATE INDEX telemetry_animal_ts ON telemetry (animal_id, ts DESC);
ALTER TABLE telemetry SET (timescaledb.compress, timescaledb.compress_segmentby = 'animal_id');
SELECT add_compression_policy('telemetry', INTERVAL '7 days');

-- raw ECG blocks (high rate) kept 30 days
CREATE TABLE ecg_blocks (ts TIMESTAMPTZ NOT NULL, animal_id TEXT NOT NULL, fs_hz SMALLINT NOT NULL, samples SMALLINT[] NOT NULL);
SELECT create_hypertable('ecg_blocks', 'ts');
SELECT add_retention_policy('ecg_blocks', INTERVAL '30 days');

-- hourly aggregates for 7 d / 30 d charts and reports
CREATE MATERIALIZED VIEW telemetry_hourly WITH (timescaledb.continuous) AS
SELECT time_bucket('1 hour', ts) AS bucket, animal_id, source,
       avg(hr)::REAL AS hr, avg(temp_c)::REAL AS temp_c, avg(activity)::REAL AS activity,
       max(temp_c) AS temp_max, max(hr) AS hr_max
FROM telemetry GROUP BY bucket, animal_id, source;
SELECT add_continuous_aggregate_policy('telemetry_hourly', start_offset => INTERVAL '3 days', end_offset => INTERVAL '1 hour', schedule_interval => INTERVAL '30 minutes');

CREATE TABLE cv_results (id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text, animal_id TEXT REFERENCES animals(id), ts TIMESTAMPTZ NOT NULL DEFAULT now(), media_url TEXT, model TEXT NOT NULL, result JSONB NOT NULL);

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
