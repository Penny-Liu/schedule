-- Private before/after receipts for explicitly authorized personnel consolidation.
create schema if not exists maintenance;
grant usage on schema maintenance to service_role;
create table if not exists maintenance.staff_merge_receipts (
 id uuid primary key default gen_random_uuid(),operation text not null unique,
 created_at timestamptz not null default clock_timestamp(),actor text not null default current_user,
 backup jsonb not null,result jsonb
);
alter table maintenance.staff_merge_receipts enable row level security;
revoke all on maintenance.staff_merge_receipts from public,anon,authenticated;
grant select,insert,update on maintenance.staff_merge_receipts to service_role;
