CREATE TABLE IF NOT EXISTS events_raw (
  id UInt64,
  type LowCardinality(String),
  version UInt8,
  created_at DateTime,
  user_id String, -- pseudonymous id only, the person mapping stays in Postgres
  objective_ids Array(Int64),
  duration_ms UInt32,
  correct Nullable(UInt8),
  client LowCardinality(String)
) ENGINE = ReplacingMergeTree
PARTITION BY toYYYYMM(created_at)
ORDER BY id;

CREATE TABLE IF NOT EXISTS daily_user_agg (
  day Date,
  user_id String,
  type LowCardinality(String),
  events UInt64,
  duration_ms UInt64,
  correct UInt64
) ENGINE = SummingMergeTree
ORDER BY (day, user_id, type);

CREATE MATERIALIZED VIEW IF NOT EXISTS daily_user_agg_mv TO daily_user_agg AS
SELECT toDate(created_at) AS day, user_id, type, count() AS events, sum(duration_ms) AS duration_ms, sum(ifNull(correct, 0)) AS correct
FROM events_raw GROUP BY day, user_id, type;

CREATE TABLE IF NOT EXISTS daily_objective_agg (
  day Date,
  objective_id Int64,
  type LowCardinality(String),
  events UInt64,
  duration_ms UInt64,
  correct UInt64
) ENGINE = SummingMergeTree
ORDER BY (day, objective_id, type);

CREATE MATERIALIZED VIEW IF NOT EXISTS daily_objective_agg_mv TO daily_objective_agg AS
SELECT toDate(created_at) AS day, objective_id, type, count() AS events, sum(duration_ms) AS duration_ms, sum(ifNull(correct, 0)) AS correct
FROM events_raw ARRAY JOIN objective_ids AS objective_id GROUP BY day, objective_id, type;
