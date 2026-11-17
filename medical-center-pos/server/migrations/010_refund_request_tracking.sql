CREATE TABLE refund_requests (
    request_key TEXT PRIMARY KEY,
    refund_id TEXT NOT NULL UNIQUE REFERENCES refunds(id),
    request_json TEXT NOT NULL,
    response_json TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);