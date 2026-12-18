begin;

-- Project administrators manage this allowlist. The public site cannot enroll an operator.
create table public.calibration_sync_operators (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.calibration_sync_operators enable row level security;
revoke all on public.calibration_sync_operators from public, anon, authenticated;
grant select on public.calibration_sync_operators to authenticated;
create policy "Operators can see their own enrollment"
  on public.calibration_sync_operators for select to authenticated
  using (user_id = (select auth.uid()));

create table public.calibration_snapshots (
  device_id text not null check (device_id ~ '^[0-9A-F]{12}$'),
  firmware_version text not null check (firmware_version ~ '^[0-9]+\.[0-9]{3}$'),
  calibrated_at_local timestamp not null,
  curve_start_second integer not null check (curve_start_second = -5),
  interval_ms integer not null check (interval_ms = 1000),
  points jsonb not null check (
    jsonb_typeof(points) = 'object' and points ?& array['A','B','C','D']
    and points - array['A','B','C','D'] = '{}'::jsonb
  ),
  payload text primary key check (length(payload) between 1 and 556 and payload ~ '^[A-Za-z0-9_-]+$'),
  uploaded_at timestamptz not null default now(),
  uploaded_by uuid not null default auth.uid()
);
alter table public.calibration_snapshots enable row level security;
revoke all on public.calibration_snapshots from public, anon, authenticated;
grant select on public.calibration_snapshots to authenticated;
grant insert (device_id, firmware_version, calibrated_at_local, curve_start_second, interval_ms, points, payload)
  on public.calibration_snapshots to authenticated;
create policy "Operators can read calibration snapshots"
  on public.calibration_snapshots for select to authenticated
  using (exists (select 1 from public.calibration_sync_operators where user_id = (select auth.uid())));
create policy "Operators can upload calibration snapshots"
  on public.calibration_snapshots for insert to authenticated
  with check (uploaded_by = (select auth.uid()) and
    exists (select 1 from public.calibration_sync_operators where user_id = (select auth.uid())));

commit;
