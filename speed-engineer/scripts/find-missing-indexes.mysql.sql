-- find-missing-indexes.mysql.sql
-- Part of the speed-engineer skill. READ-ONLY: it only reads sys / performance_schema / information_schema.
-- For MySQL 5.7+ / 8.x (needs performance_schema on, which is the default) and the sys schema.
-- MariaDB: sections 1 and 4 need a sys schema; sections 2-3 need performance_schema enabled; section 5 works everywhere.
--
-- Note: InnoDB already creates an index for every foreign key, so on MySQL the usual gaps are
-- composite indexes for "filter + sort" and indexes on columns used without a foreign key.
-- That's why this script looks at what the server actually did (full scans), not at FKs.
--
-- The counters in sections 1-4 are since the last server restart: run it after real traffic.
--
-- How to run:
--   mysql -h HOST -u USER -p DBNAME < scripts/find-missing-indexes.mysql.sql
--   (or paste into MySQL Workbench / your host's SQL console, with the app's database selected)
--
-- Do NOT run fixes straight on production: put them in a migration, and use online DDL
-- (algorithm=inplace, lock=none) or gh-ost / pt-online-schema-change for big tables.

-- ---------------------------------------------------------------------------
-- 1) Tables read most by full table scans (a sign a WHERE/ORDER BY column has no index)
-- ---------------------------------------------------------------------------
select object_name           as table_name,
       rows_full_scanned,
       latency               as time_spent_scanning
from sys.schema_tables_with_full_table_scans
where object_schema = database()
order by rows_full_scanned desc
limit 20;

-- ---------------------------------------------------------------------------
-- 2) Queries that ran without a (good) index, most frequent first
--    Run EXPLAIN on each one to see which index it needs.
-- ---------------------------------------------------------------------------
--    Reads performance_schema directly so the query text isn't cut off in the middle,
--    and skips this script's own queries.
select left(digest_text, 300)                                    as query_shape,
       count_star                                                as exec_count,
       sum_no_index_used                                         as no_index_used_count,
       sum_no_good_index_used                                    as no_good_index_used_count,
       round(100 * sum_no_index_used / count_star)               as no_index_used_pct,
       round(sum_rows_examined / count_star)                     as rows_examined_avg,
       round(sum_rows_sent / count_star)                         as rows_sent_avg
from performance_schema.events_statements_summary_by_digest
where schema_name = database()
  and (sum_no_index_used > 0 or sum_no_good_index_used > 0)
  and digest_text not like '%`sys` .%'
  and digest_text not like '%performance_schema%'
  and digest_text not like '%information_schema%'
order by sum_no_index_used desc
limit 20;

-- ---------------------------------------------------------------------------
-- 3) Queries that sort in memory/on disk (often fixed by an index matching ORDER BY)
-- ---------------------------------------------------------------------------
select left(digest_text, 300)   as query_shape,
       count_star               as exec_count,
       sum_sort_merge_passes    as sort_merge_passes,
       sum_sort_scan            as sorts_using_scans,
       sum_sort_rows            as rows_sorted
from performance_schema.events_statements_summary_by_digest
where schema_name = database()
  and sum_sort_rows > 0
  and digest_text not like '%`sys` .%'
  and digest_text not like '%performance_schema%'
  and digest_text not like '%information_schema%'
order by sum_sort_rows desc
limit 20;

-- ---------------------------------------------------------------------------
-- 4) Indexes never used since restart, and indexes made redundant by another one.
--    They slow down writes. Don't drop them blindly: check over a full business cycle.
--    Never drop an index that backs a foreign key (InnoDB needs it for the FK checks).
-- ---------------------------------------------------------------------------
select object_name as table_name, index_name, 'unused since restart' as note
from sys.schema_unused_indexes
where object_schema = database();

select table_name, redundant_index_name, redundant_index_columns,
       dominant_index_name, dominant_index_columns
from sys.schema_redundant_indexes
where table_schema = database();

-- ---------------------------------------------------------------------------
-- 5) Biggest tables (estimated rows): focus the review here first
-- ---------------------------------------------------------------------------
select table_name,
       table_rows                                       as estimated_rows,
       round((data_length + index_length) / 1024 / 1024) as size_mb
from information_schema.tables
where table_schema = database()
  and table_type = 'BASE TABLE'
order by table_rows desc
limit 20;
