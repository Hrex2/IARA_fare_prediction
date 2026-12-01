"""Consistent SQLite backup, validation, and non-destructive restore candidates."""
import argparse
from contextlib import closing
import json
import os
from pathlib import Path
import sqlite3
import tempfile


SCHEMA_VERSION = 2
TABLES = (
    "observation_search",
    "fare_observation",
    "observation_attempt",
    "fare_watch",
    "watch_event",
    "local_notification",
)


def validate(path):
    """Check a closed database copy without changing it."""
    path = Path(path).expanduser().resolve()
    if not path.is_file():
        raise FileNotFoundError(f"SQLite database not found: {path}")
    uri = path.as_uri() + "?mode=ro"
    with closing(sqlite3.connect(uri, uri=True, timeout=30)) as db:
        db.execute("PRAGMA busy_timeout=30000")
        integrity = db.execute("PRAGMA integrity_check").fetchone()[0]
        if integrity != "ok":
            raise ValueError(f"SQLite integrity check failed: {integrity}")
        violations = db.execute("PRAGMA foreign_key_check").fetchall()
        if violations:
            raise ValueError(f"SQLite foreign key check failed ({len(violations)} rows)")
        version = db.execute("PRAGMA user_version").fetchone()[0]
        if version != SCHEMA_VERSION:
            raise ValueError(f"Expected IARA schema version {SCHEMA_VERSION}; found {version}")
        tables = {row[0] for row in db.execute(
            "SELECT name FROM sqlite_master WHERE type='table'")}
        missing = sorted(set(TABLES) - tables)
        if missing:
            raise ValueError(f"SQLite database is missing IARA tables: {', '.join(missing)}")
        counts = {table: db.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
                  for table in TABLES}
    return {"status": "ok", "schema_version": version, "counts": counts}


def _copy_consistent(source, destination):
    source = Path(source).expanduser().resolve()
    destination = Path(destination).expanduser().resolve()
    if source == destination:
        raise ValueError("Source and destination must be different files")
    if not source.is_file():
        raise FileNotFoundError(f"SQLite source not found: {source}")
    if destination.exists():
        raise FileExistsError(f"Refusing to overwrite existing destination: {destination}")
    destination.parent.mkdir(parents=True, exist_ok=True)

    fd, temporary_name = tempfile.mkstemp(
        prefix=f".{destination.name}.incomplete-", suffix=".sqlite3",
        dir=destination.parent,
    )
    os.close(fd)
    temporary = Path(temporary_name)
    try:
        with closing(sqlite3.connect(source, timeout=30)) as source_db:
            source_db.execute("PRAGMA busy_timeout=30000")
            with closing(sqlite3.connect(temporary, timeout=30)) as destination_db:
                source_db.backup(destination_db, pages=256, sleep=0.1)
        result = validate(temporary)
        # Linking publishes the completed file atomically and fails if another
        # process created the destination; it never overwrites newer data.
        os.link(temporary, destination)
        return result
    finally:
        temporary.unlink(missing_ok=True)


def backup(source, destination):
    """Create a transactionally consistent copy, including committed WAL data."""
    return _copy_consistent(source, destination)


def restore_candidate(backup_path, destination):
    """Copy a verified backup to a new candidate path; never replace the live DB."""
    validate(backup_path)
    return _copy_consistent(backup_path, destination)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    check = commands.add_parser("validate", help="Check schema, integrity, and foreign keys")
    check.add_argument("--database", required=True)
    save = commands.add_parser("backup", help="Create a consistent backup without overwriting")
    save.add_argument("--source", required=True)
    save.add_argument("--destination", required=True)
    restore = commands.add_parser("restore", help="Build a new restore candidate without overwriting")
    restore.add_argument("--backup", required=True)
    restore.add_argument("--destination", required=True)
    args = parser.parse_args(argv)

    if args.command == "validate":
        result = validate(args.database)
    elif args.command == "backup":
        result = backup(args.source, args.destination)
        result["backup"] = str(Path(args.destination).resolve())
    else:
        result = restore_candidate(args.backup, args.destination)
        result["restore_candidate"] = str(Path(args.destination).resolve())
    print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    main()
