-- Gamermon D1 Database Schema (v1)
-- Supports unified Global XP across all games + per-game stats, match history, and achievements.
-- Zero cosmetics by design.

CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  handle TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('guest', 'discord')),
  discord_id TEXT UNIQUE,
  avatar_url TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS player_game_stats (
  player_id TEXT NOT NULL,
  game_id TEXT NOT NULL CHECK (game_id IN ('monopoly', 'mafia', 'cah', 'blitz')),
  xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
  games_played INTEGER NOT NULL DEFAULT 0 CHECK (games_played >= 0),
  wins INTEGER NOT NULL DEFAULT 0 CHECK (wins >= 0),
  current_streak INTEGER NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
  best_streak INTEGER NOT NULL DEFAULT 0 CHECK (best_streak >= 0),
  stats_json TEXT NOT NULL DEFAULT '{}',
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (player_id, game_id),
  FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  room_code TEXT NOT NULL,
  game_id TEXT NOT NULL CHECK (game_id IN ('monopoly', 'mafia', 'cah', 'blitz')),
  mode TEXT NOT NULL,
  started_at_ms INTEGER NOT NULL,
  ended_at_ms INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  summary_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS match_participants (
  match_id TEXT NOT NULL,
  player_id TEXT,
  display_name TEXT NOT NULL,
  is_bot INTEGER NOT NULL DEFAULT 0 CHECK (is_bot IN (0, 1)),
  placement INTEGER NOT NULL CHECK (placement >= 1),
  net_worth INTEGER,
  xp_earned INTEGER NOT NULL DEFAULT 0 CHECK (xp_earned >= 0),
  PRIMARY KEY (match_id, display_name, placement),
  FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
  FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS achievements (
  player_id TEXT NOT NULL,
  game_id TEXT NOT NULL CHECK (game_id IN ('monopoly', 'mafia', 'cah', 'blitz')),
  achievement_id TEXT NOT NULL,
  bonus_xp INTEGER NOT NULL DEFAULT 0 CHECK (bonus_xp >= 0),
  unlocked_at_ms INTEGER NOT NULL,
  PRIMARY KEY (player_id, game_id, achievement_id),
  FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_pgs_game_xp ON player_game_stats (game_id, xp DESC);
CREATE INDEX IF NOT EXISTS idx_pgs_game_wins ON player_game_stats (game_id, wins DESC);
CREATE INDEX IF NOT EXISTS idx_matches_game_ended ON matches (game_id, ended_at_ms DESC);
CREATE INDEX IF NOT EXISTS idx_mp_player ON match_participants (player_id);
CREATE INDEX IF NOT EXISTS idx_ach_player ON achievements (player_id, game_id);
