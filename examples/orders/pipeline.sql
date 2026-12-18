-- Relative millisecond times keep the synthetic schedule independent of the host clock.
PRAGMA foreign_keys = ON;

CREATE TABLE order_changes (
    change_id TEXT PRIMARY KEY,
    order_no TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK (revision >= 0),
    amount_minor INTEGER NOT NULL,
    created_ms INTEGER NOT NULL,
    UNIQUE (order_no, revision)
);
CREATE TABLE outbox (
    message_id TEXT PRIMARY KEY REFERENCES order_changes(change_id),
    recorded_ms INTEGER NOT NULL
);

-- These writes and their corresponding messages share a commit.
BEGIN;
INSERT INTO order_changes VALUES
    ('evt-100', 'north,100', 1, 3400,      0),
    ('evt-102', 'order-102', 1, 1200,  20000),
    ('evt-103', 'order-103', 1, 4100,  30000),
    ('evt-104', 'order-104', 2, 9500,  40000),
    ('evt-105', 'order-105', 1, 6300,  50000),
    ('evt-106', 'order-106', 1, 2200,  60000),
    ('evt-107', 'order-107', 1, 1300,  70000),
    ('evt-108', 'order-107', 2, 1400,  71000),
    ('evt-109', 'order-109', 1, 8300, 115000);
INSERT INTO outbox SELECT change_id, created_ms FROM order_changes;
COMMIT;

-- A split write. The order commits, then the separate notification transaction aborts.
BEGIN;
INSERT INTO order_changes VALUES ('evt-101', 'order-101', 1, 5200, 10000);
COMMIT;
BEGIN;
INSERT INTO outbox VALUES ('evt-101', 10000);
ROLLBACK;

-- Capture and broker observations are simulated. Source rows in this lab are immutable.
CREATE VIEW capture_log AS
SELECT message_id, recorded_ms + 100 AS seen_ms, order_no, revision, amount_minor
FROM outbox JOIN order_changes ON change_id = message_id;
CREATE VIEW broker_log AS
SELECT *, seen_ms + 100 AS appended_ms,
       9007199254740992 + ROW_NUMBER() OVER (ORDER BY seen_ms, message_id) AS position
FROM capture_log;

CREATE TABLE attempts (
    event_id TEXT REFERENCES outbox(message_id),
    attempt INTEGER NOT NULL,
    received_ms INTEGER NOT NULL,
    PRIMARY KEY (event_id, attempt)
);
INSERT INTO attempts SELECT message_id, 1, appended_ms + 100 FROM broker_log;
-- Two acknowledgements go missing. Both deliveries return with the same event ID.
INSERT INTO attempts SELECT message_id, 2, appended_ms + 2200 FROM broker_log
WHERE message_id IN ('evt-102', 'evt-103');

CREATE VIEW pending_writes AS
SELECT event_id, attempt, order_no,
       CASE WHEN event_id = 'evt-104' THEN revision - 1 ELSE revision END AS revision,
       CASE WHEN event_id = 'evt-104' THEN 9000 ELSE amount_minor END AS amount_minor,
       received_ms + CASE event_id
           WHEN 'evt-105' THEN 34700  -- warehouse batch takes 35 seconds end to end
           WHEN 'evt-107' THEN 3700   -- revision 2 lands before revision 1
           WHEN 'evt-109' THEN 9700   -- outside this snapshot
           ELSE 200 END AS committed_ms
FROM attempts JOIN broker_log ON event_id = message_id;

CREATE TABLE processed (event_id TEXT PRIMARY KEY REFERENCES outbox(message_id));
CREATE TABLE projection_commits (
    entry_no INTEGER PRIMARY KEY,
    event_id TEXT REFERENCES outbox(message_id),
    order_no TEXT NOT NULL,
    revision INTEGER NOT NULL,
    amount_minor INTEGER NOT NULL,
    committed_ms INTEGER NOT NULL
);
