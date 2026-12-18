begin;

create table public.measurement_diagnostics (
  device_id text not null,
  measurement_epoch bigint not null,
  reading_ts timestamptz not null,
  firmware_version text not null,
  summary jsonb not null,
  primary key (device_id, measurement_epoch),
  foreign key (device_id, reading_ts)
    references public.readings (device_id, reading_ts) on delete cascade
);

create index measurement_diagnostics_reading_idx
  on public.measurement_diagnostics (device_id, reading_ts);

alter table public.measurement_diagnostics enable row level security;
revoke all on public.measurement_diagnostics from public, anon, authenticated;
grant select on public.measurement_diagnostics to authenticated;
create policy "Calibration operators can read measurement diagnostics"
  on public.measurement_diagnostics for select to authenticated
  using (exists (select 1 from public.calibration_sync_operators where user_id = (select auth.uid())));

-- Normal NFC sync does not require a login. It may append one validated
-- summary to an existing reading, with repeat taps treated as duplicates.
create function public.save_measurement_diagnostic(
  p_device_id text, p_reading_ts timestamptz, p_firmware text, p_payload text
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  bytes bytea;
  epoch bigint;
  fields integer[] := array[]::integer[];
begin
  if p_device_id is null or p_device_id !~ '^[0-9A-F]{12}$' or
     p_firmware is null or p_firmware !~ '^[0-9]+\.[0-9]{3}$' or
     p_payload is null or p_payload !~ '^[A-Za-z0-9_-]{32}$' or
     p_reading_ts is null then
    raise exception 'Invalid measurement diagnostic' using errcode = '22023';
  end if;

  bytes := decode(translate(p_payload, '-_', '+/'), 'base64');
  if get_byte(bytes, 0) <> 1 or get_byte(bytes, 1) > 1 then
    raise exception 'Unsupported measurement diagnostic' using errcode = '22023';
  end if;

  epoch := get_byte(bytes, 2)::bigint * 16777216 + get_byte(bytes, 3) * 65536
         + get_byte(bytes, 4) * 256 + get_byte(bytes, 5);
  if epoch = 0 or p_reading_ts <>
      to_timestamp(epoch - epoch % 86400 + least((epoch % 86400 + 30) / 60, 1295) * 60) then
    raise exception 'Diagnostic does not match the measurement minute' using errcode = '22023';
  end if;

  for i in 0..8 loop
    fields := array_append(fields, get_byte(bytes, 6 + i * 2) * 256 + get_byte(bytes, 7 + i * 2));
  end loop;
  if fields[1] > 40950 or fields[2] > 40950 then
    raise exception 'Invalid sensor voltage in measurement diagnostic' using errcode = '22023';
  end if;

  for i in 7..8 loop
    fields[i] := case when fields[i] = 32768 then null
                      when fields[i] > 32768 then fields[i] - 65536
                      else fields[i] end;
  end loop;

  insert into public.measurement_diagnostics (device_id, measurement_epoch, reading_ts, firmware_version, summary)
  values (p_device_id, epoch, p_reading_ts, p_firmware, jsonb_build_object(
    'version', 1,
    'mode', case when get_byte(bytes, 1) = 1 then 'qc' else 'breath' end,
    'baseline_mv', fields[1] / 10.0,
    'endpoint_mv', fields[2] / 10.0,
    'rest_minutes', nullif(fields[3], 65535),
    'boost_seconds', nullif(fields[4], 65535) / 10.0,
    'warmup_seconds', nullif(fields[5], 65535) / 10.0,
    'response_seconds', nullif(fields[6], 65535) / 10.0,
    'baseline_slope_mv_s', fields[7] / 100.0,
    'endpoint_slope_mv_s', fields[8] / 100.0,
    'endpoint_noise_mv', nullif(fields[9], 65535) / 100.0
  ))
  on conflict (device_id, measurement_epoch) do nothing;
end;
$$;
revoke all on function public.save_measurement_diagnostic(text, timestamptz, text, text) from public;
grant execute on function public.save_measurement_diagnostic(text, timestamptz, text, text)
  to anon, authenticated;

commit;
