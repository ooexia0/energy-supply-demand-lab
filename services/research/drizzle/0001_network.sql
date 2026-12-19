ALTER TABLE calls ADD COLUMN network TEXT;
CREATE INDEX IF NOT EXISTS calls_day ON calls(day);
CREATE INDEX IF NOT EXISTS calls_time ON calls(called);
CREATE INDEX IF NOT EXISTS calls_network ON calls(network,day,called);
CREATE TABLE IF NOT EXISTS rate_salts (day TEXT PRIMARY KEY NOT NULL, salt TEXT NOT NULL);
