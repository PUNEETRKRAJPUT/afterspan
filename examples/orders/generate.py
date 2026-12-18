"""Build the order incident in a fresh in-memory SQLite database and export six snapshots."""

import argparse
import csv
import hashlib
import io
import json
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
START = datetime(2026, 6, 3, 9, 0, 0, tzinfo=timezone.utc)
CUTOFF = 120_000


def stamp(milliseconds):
    instant = START + timedelta(milliseconds=milliseconds)
    return instant.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def encode(data):
    return json.dumps(data, sort_keys=True, ensure_ascii=False, separators=(",", ":"))


def digest(order, version, amount_minor):
    business = {"order": order, "revision": version, "amount_minor": amount_minor}
    return hashlib.sha256(encode(business).encode("utf-8")).hexdigest()


def seed(db):
    db.executescript((HERE / "pipeline.sql").read_text(encoding="utf-8"))
    work = db.execute("""
        SELECT event_id, order_no, revision, amount_minor, committed_ms
        FROM pending_writes WHERE committed_ms <= ?
        ORDER BY committed_ms, event_id, attempt
    """, (CUTOFF,)).fetchall()
    for row in work:
        with db:
            # In the healthy path the receipt and the effect commit atomically.
            # One broken handler bypasses that receipt on both attempts.
            if row[0] != "evt-103":
                accepted = db.execute("INSERT OR IGNORE INTO processed VALUES (?)", (row[0],))
                if accepted.rowcount == 0:
                    continue
            db.execute("INSERT INTO projection_commits VALUES (NULL, ?, ?, ?, ?, ?)", row)
    db.create_function("stamp", 1, stamp)
    db.create_function("digest", 3, digest)


def csv_file(cursor):
    output = io.StringIO(newline="")
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(column[0] for column in cursor.description)
    writer.writerows(cursor)
    return output.getvalue()


def lines(records):
    return "".join(encode(record) + "\n" for record in records)


def export(db):
    # The CDC exporter drops one observation. Its broker and sink rows still exist.
    captures = db.execute("""
        SELECT message_id, stamp(seen_ms), order_no, revision,
               digest(order_no, revision, amount_minor)
        FROM capture_log WHERE message_id <> 'evt-106' ORDER BY seen_ms, message_id
    """)
    broker = db.execute("""
        SELECT message_id, stamp(appended_ms), order_no, revision,
               digest(order_no, revision, amount_minor), position
        FROM broker_log ORDER BY position
    """)
    return {
        "source.csv": csv_file(db.execute("""
            SELECT change_id, stamp(created_ms) AS created_at, order_no, revision,
                   digest(order_no, revision, amount_minor) AS state_hash
            FROM order_changes ORDER BY created_ms, change_id
        """)),
        "outbox.csv": csv_file(db.execute("""
            SELECT message_id, stamp(recorded_ms) AS recorded_at
            FROM outbox ORDER BY recorded_ms, message_id
        """)),
        "capture.jsonl": lines(
            {"observed_at": time, "payload": {"after": {
                "id": event, "order": key, "revision": version, "state_hash": fingerprint
            }}}
            for event, time, key, version, fingerprint in captures
        ),
        "broker.jsonl": lines(
            {"topic": "orders.changes", "partition": 2, "offset": str(offset),
             "key": key, "appended_at": time, "payload": {
                 "id": event, "revision": version, "state_hash": fingerprint
             }}
            for event, time, key, version, fingerprint, offset in broker
        ),
        "consumer.csv": csv_file(db.execute("""
            SELECT event_id, stamp(received_ms) AS received_at,
                   'attempt-' || event_id || '-' || attempt AS attempt_trace
            FROM attempts ORDER BY received_ms, event_id, attempt
        """)),
        "projection.csv": csv_file(db.execute("""
            SELECT event_id, stamp(committed_ms) AS committed_at, order_no, revision,
                   digest(order_no, revision, amount_minor) AS state_hash,
                   'entry-' || entry_no AS receipt
            FROM projection_commits ORDER BY entry_no
        """)),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Compare the six files without writing.")
    options = parser.parse_args()
    manifest = json.loads((HERE / "manifest.json").read_text(encoding="utf-8"))
    if manifest["asOf"] != stamp(CUTOFF):
        raise SystemExit("The manifest cutoff differs from the order simulation.")
    db = sqlite3.connect(":memory:")
    try:
        seed(db)
        files = export(db)
    finally:
        db.close()
    if set(files) != {entry["path"] for entry in manifest["files"]}:
        raise SystemExit("The manifest and fixture filenames differ.")
    for name, content in files.items():
        file = HERE / name
        data = content.encode("utf-8")
        if options.check:
            if not file.is_file() or file.read_bytes() != data:
                raise SystemExit("Snapshot differs from the SQL fixture in " + name)
        else:
            file.write_bytes(data)
    print("Verified six order snapshots." if options.check else "Exported six order snapshots.")


if __name__ == "__main__":
    main()
