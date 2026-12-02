# SQLite backup and recovery

## Current storage behavior

`IARA_OBSERVATIONS_DB` selects the SQLite file and defaults to `var/observations.sqlite3`. The Phase 1 migration creates observation/search/attempt tables; Phase 2 adds `fare_watch`, `watch_event`, and `local_notification`, then sets SQLite `user_version` to 2. Startup runs the idempotent migration before Uvicorn accepts requests. Connections use SQLite's default rollback journal and enable foreign keys. Observations, watches, and local notification events are committed to the same file; the worker is manually invoked with `python -m backend.watches`.

The Render blueprint mounts `/var/data` and sets `IARA_OBSERVATIONS_DB=/var/data/observations.sqlite3`. The Docker image runs one Uvicorn worker. A Render disk is available to one service instance only, cannot be shared with a separate cron/worker service, and prevents multi-instance scaling. Render currently documents automatic daily disk snapshots retained for seven days. Restoring one replaces the full disk and discards later writes; it is not a substitute for a separately verified SQLite backup. **No IARA-managed backup automation or off-host backup destination is configured.** Confirm snapshot eligibility and current retention in the account before relying on it. See the [Render disk snapshot documentation](https://render.com/docs/disks#disk-snapshots).

## Create a consistent backup

Use `backend.sqlite_ops backup`, which calls Python's SQLite online backup API rather than copying the live `.sqlite3` file. The API gives a consistent snapshot while SQLite coordinates concurrent writes and includes committed WAL data. The tool validates the result with `PRAGMA integrity_check`, `PRAGMA foreign_key_check`, and the expected IARA schema version before publishing it. It refuses an existing destination and uses an atomic no-overwrite hard link; put its temporary and final files on a filesystem that supports hard links.

In a local PowerShell session, substitute the actual database path and an encrypted backup directory outside the checkout and outside the source disk:

```powershell
$sourceDb = $env:IARA_OBSERVATIONS_DB
$backupRoot = 'E:\private\iara-backups'
$stamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')
$backupFile = Join-Path $backupRoot "iara-$stamp.sqlite3"
python -m backend.sqlite_ops backup --source $sourceDb --destination $backupFile
python -m backend.sqlite_ops validate --database $backupFile
Get-FileHash -Algorithm SHA256 -LiteralPath $backupFile
```

Create the directory on a different encrypted volume or transfer the validated file promptly to a private, access-controlled backup location. Never put it in the Git checkout, public GitHub, the same disk being protected, or an unencrypted shared folder. The command prints table counts; retain that output and the SHA-256 digest with the backup metadata. Do not expose the file through a public HTTP route.

For the Render service, run the command only in an authorized shell attached to the live instance, with `IARA_OBSERVATIONS_DB` pointing to `/var/data/observations.sqlite3`. Write a short-lived candidate to a private staging directory, validate it, then use a platform-supported secure transfer to copy it off the instance. Do not leave the only copy under `/var/data` or `/tmp`. Render's separate one-off/cron services cannot read this web service's disk. If there is no safe shell and transfer path for the selected plan, backup readiness is blocked; do not deploy personal watch data until an off-host process is approved.

SQLite's online backup API can wait behind database locks; this helper waits up to 30 seconds per SQLite connection. Run it during lower activity where practical. If it reports `database is locked`, keep the current database untouched and retry after activity falls. Do not copy only the main database file while it is live; that can omit commits in a WAL file or capture inconsistent pages.

## Frequency and retention

Suggested manual schedule while watches are enabled:

- Daily backup, plus immediately before every application deployment or schema migration.
- Retain seven daily copies, four weekly copies, and three month-end copies.
- Store the retained copies encrypted and access-controlled in a separate failure domain. Apply the same privacy controls as the database itself.
- Verify each new backup with the CLI and compare its expected table counts and SHA-256. Periodically perform the restore-candidate procedure below.

These are recommendations only. There is no scheduler, remote backup target, retention job, or automated integrity check implemented. Render's daily disk snapshots are a supplementary full-disk recovery path, not an application-managed backup. They retain only seven days according to current documentation, and restoring one loses all later writes. Confirm snapshot storage charges and eligibility in the Render account. Keep a verified encrypted off-host SQLite backup as the recovery copy for routine mistakes, corruption, and longer retention.

## Restore without replacing the current database

First pause traffic and stop the app/worker so no process writes to either database. Verify the chosen backup before using it. The CLI restores into a **new path** and refuses to overwrite an existing file:

```powershell
python -m backend.sqlite_ops validate --database 'E:\private\iara-backups\iara-20261201T120000Z.sqlite3'
python -m backend.sqlite_ops restore --backup 'E:\private\iara-backups\iara-20261201T120000Z.sqlite3' --destination 'E:\iara-recovery\observations-candidate.sqlite3'
python -m backend.sqlite_ops validate --database 'E:\iara-recovery\observations-candidate.sqlite3'
```

Review schema version, observation/watch/event counts, file digest, and any incident-time-specific expectations. Never restore directly over the existing database. Keep the current database unchanged as a separate incident copy. Promote a validated candidate only during a maintenance window after recording the current file's identity and an additional verified backup; for Render, point `IARA_OBSERVATIONS_DB` at a new candidate path under `/var/data` rather than overwriting the live file, then restart the service. Keep the previous database until the new service passes `/api/health`, `/api/observations/latest`, watch-list, and read-only history checks.

If the deployment fails, stop it and roll back the application image/configuration while preserving the current database. Only restore data if integrity checks or the incident evidence show that the database itself needs recovery. If restoring, create another new candidate from the selected backup; do not overwrite a newer valid file. Confirm the code version supports schema version 2 before starting it. This repository has no automated rollback or backup restore job.

## Disposable verification

The automated test `tests/test_sqlite_ops.py` creates a fresh temporary database, migrates it, adds a fixture observation, creates and delivers a fixture watch, backs it up, validates and restores it to another temporary path, and verifies integrity, foreign keys, observations, watch state, and notification history. It also verifies that an existing destination is not overwritten:

```powershell
python -m pytest -q tests/test_sqlite_ops.py
```

Never use the live Render database or a developer's regular `var/observations.sqlite3` to test recovery.
