-- Gamermon D1 Database Schema (v2): Friends & Room Invites (for signed-in accounts)

CREATE TABLE IF NOT EXISTS friendships (
  user_a TEXT NOT NULL,
  user_b TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (user_a, user_b),
  CHECK (user_a < user_b),
  FOREIGN KEY (user_a) REFERENCES players(id) ON DELETE CASCADE,
  FOREIGN KEY (user_b) REFERENCES players(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_friendships_a ON friendships (user_a, status);
CREATE INDEX IF NOT EXISTS idx_friendships_b ON friendships (user_b, status);

CREATE TABLE IF NOT EXISTS room_invites (
  id TEXT PRIMARY KEY,
  room_code TEXT NOT NULL,
  from_player_id TEXT NOT NULL,
  to_player_id TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  UNIQUE (room_code, to_player_id),
  FOREIGN KEY (from_player_id) REFERENCES players(id) ON DELETE CASCADE,
  FOREIGN KEY (to_player_id) REFERENCES players(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_room_invites_to ON room_invites (to_player_id, created_at_ms DESC);
