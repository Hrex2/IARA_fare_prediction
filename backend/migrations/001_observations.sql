BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS observation_search (
    search_id TEXT PRIMARY KEY,
    criteria TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS fare_observation (
    search_id TEXT NOT NULL REFERENCES observation_search,
    is_fixture INTEGER NOT NULL CHECK (is_fixture IN (0, 1)),
    source TEXT NOT NULL,
    observed_at TEXT NOT NULL,
    retrieved_at TEXT NOT NULL,
    amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
    PRIMARY KEY (search_id, is_fixture, source, observed_at)
);
CREATE TABLE IF NOT EXISTS observation_attempt (
    search_id TEXT NOT NULL REFERENCES observation_search,
    is_fixture INTEGER NOT NULL CHECK (is_fixture IN (0, 1)),
    source TEXT NOT NULL,
    checked_at TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('success', 'failed', 'rejected')),
    reason TEXT,
    PRIMARY KEY (search_id, is_fixture, source, checked_at)
);
PRAGMA user_version = 1;
COMMIT;
