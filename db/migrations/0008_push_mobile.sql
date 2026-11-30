-- Notifications push de l'app mobile : jetons Expo des téléphones connectés (un compte peut en avoir plusieurs).
CREATE TABLE push_tokens (
  token TEXT PRIMARY KEY CHECK (token GLOB 'ExponentPushToken[[]*]' OR token GLOB 'ExpoPushToken[[]*]'),
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('android', 'ios')),
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL
);
CREATE INDEX idx_push_tokens_user ON push_tokens(user_id);
