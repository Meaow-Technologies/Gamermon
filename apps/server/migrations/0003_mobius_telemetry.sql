-- Gamermon D1 Database Schema (v3): Secret Möbius Citadel Telemetry Logs

CREATE TABLE IF NOT EXISTS mobius_telemetry (
  id TEXT PRIMARY KEY,
  room_code TEXT NOT NULL,
  is_sandbox INTEGER NOT NULL DEFAULT 0,
  player_count INTEGER NOT NULL,
  rounds INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  winner_name TEXT,
  summary_json TEXT NOT NULL,
  rules_json TEXT NOT NULL,
  events_json TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mobius_telemetry_created ON mobius_telemetry (created_at_ms DESC);
