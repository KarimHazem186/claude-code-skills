-- find-missing-indexes.sqlserver.sql
-- Part of the speed-engineer skill. READ-ONLY: it only reads system catalog views and DMVs.
-- For SQL Server 2017+ and Azure SQL Database (uses STRING_AGG).
-- Section 2 needs VIEW SERVER STATE (on Azure SQL: VIEW DATABASE STATE).
--
-- SQL Server does NOT index foreign key columns automatically, so section 1 often finds real gaps.
-- Section 2 is SQL Server's own list of indexes it wished it had, since the last restart.
--
-- How to run: open in SSMS / Azure Data Studio with the app's database selected, then Execute.
--
-- Do NOT run suggested statements straight on production: review them (the optimizer's suggestions
-- often overlap), put the ones you need in a migration, and use WITH (ONLINE = ON) where your edition supports it.

-- ---------------------------------------------------------------------------
-- 1) Foreign keys whose columns are not the leading columns of any index
-- ---------------------------------------------------------------------------
with fk as (
  select fk.object_id                 as fk_id,
         fk.name                      as fk_name,
         fk.parent_object_id          as table_id,
         count(*)                     as col_count
  from sys.foreign_keys fk
  join sys.foreign_key_columns fkc on fkc.constraint_object_id = fk.object_id
  group by fk.object_id, fk.name, fk.parent_object_id
)
select quotename(object_schema_name(fk.table_id)) + '.' + quotename(object_name(fk.table_id)) as table_name,
       fk.fk_name,
       string_agg(c.name, ', ') within group (order by fkc.constraint_column_id)          as fk_columns,
       (select sum(ps.row_count) from sys.dm_db_partition_stats ps
         where ps.object_id = fk.table_id and ps.index_id in (0, 1))                        as row_count,
       'create index ' + quotename('IX_' + object_name(fk.table_id) + '_' +
           string_agg(c.name, '_') within group (order by fkc.constraint_column_id)) +
       ' on ' + quotename(object_schema_name(fk.table_id)) + '.' + quotename(object_name(fk.table_id)) +
       ' (' + string_agg(quotename(c.name), ', ') within group (order by fkc.constraint_column_id) + ');'
                                                                                            as suggested_index
from fk
join sys.foreign_key_columns fkc on fkc.constraint_object_id = fk.fk_id
join sys.columns c on c.object_id = fkc.parent_object_id and c.column_id = fkc.parent_column_id
where not exists (
  -- an index "covers" the FK when every FK column is among its first N key columns
  select 1
  from sys.indexes i
  where i.object_id = fk.table_id
    and i.is_hypothetical = 0
    and i.has_filter = 0
    and i.type in (1, 2)                     -- clustered / nonclustered rowstore
    and not exists (
      select 1
      from sys.foreign_key_columns fkc2
      where fkc2.constraint_object_id = fk.fk_id
        and not exists (
          select 1 from sys.index_columns ic
          where ic.object_id = i.object_id
            and ic.index_id = i.index_id
            and ic.column_id = fkc2.parent_column_id
            and ic.key_ordinal between 1 and fk.col_count
        )
    )
)
group by fk.table_id, fk.fk_name
order by row_count desc;

-- ---------------------------------------------------------------------------
-- 2) SQL Server's missing-index suggestions, biggest expected benefit first
-- ---------------------------------------------------------------------------
select top (20)
       convert(decimal(18, 0), migs.avg_total_user_cost * migs.avg_user_impact
                               * (migs.user_seeks + migs.user_scans))      as improvement_measure,
       mid.statement                                                        as table_name,
       mid.equality_columns,
       mid.inequality_columns,
       mid.included_columns,
       migs.user_seeks,
       migs.user_scans,
       migs.avg_user_impact                                                 as avg_impact_pct,
       'create index IX_missing_' + convert(varchar(10), mig.index_group_handle) + '_'
         + convert(varchar(10), mid.index_handle)
         + ' on ' + mid.statement
         + ' (' + isnull(mid.equality_columns, '')
         + case when mid.equality_columns is not null and mid.inequality_columns is not null then ', ' else '' end
         + isnull(mid.inequality_columns, '') + ')'
         + isnull(' include (' + mid.included_columns + ')', '') + ';'      as suggested_index
from sys.dm_db_missing_index_groups mig
join sys.dm_db_missing_index_group_stats migs on migs.group_handle = mig.index_group_handle
join sys.dm_db_missing_index_details mid on mid.index_handle = mig.index_handle
where mid.database_id = db_id()
order by improvement_measure desc;
