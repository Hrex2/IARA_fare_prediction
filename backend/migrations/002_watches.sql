BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS fare_watch (
    id INTEGER PRIMARY KEY,
    owner TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('target','drop','reminder')),
    fixed_search_id TEXT REFERENCES observation_search,
    criteria TEXT NOT NULL,
    first_date TEXT NOT NULL,
    last_date TEXT NOT NULL,
    target_minor INTEGER,
    created_at TEXT NOT NULL,
    deadline TEXT NOT NULL,
    timezone TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    state TEXT NOT NULL CHECK(state IN ('active','pending_baseline','matched','reminded','cancelled','expired')),
    baseline TEXT
);
CREATE TABLE IF NOT EXISTS watch_event (
    watch_id INTEGER PRIMARY KEY REFERENCES fare_watch,
    payload TEXT NOT NULL,
    delivered_at TEXT
);
CREATE TABLE IF NOT EXISTS local_notification (
    watch_id INTEGER PRIMARY KEY REFERENCES watch_event,
    payload TEXT NOT NULL,
    delivered_at TEXT NOT NULL
);
PRAGMA user_version=2;
COMMIT;
