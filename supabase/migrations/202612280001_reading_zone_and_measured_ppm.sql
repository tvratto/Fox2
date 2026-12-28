begin;

-- Older clients still write the history Zone to ppm. Keep that field usable
-- while exposing it under its correct name for new readers.
alter table public.readings
  add column zone numeric generated always as (ppm) stored,
  add column measured_ppm numeric(8,3) check (measured_ppm >= 0);

comment on column public.readings.ppm is
  'Legacy sync field containing Zone values. Use measured_ppm for actual acetone concentration.';
comment on column public.readings.zone is
  'Zone from the normal sync history. Grouped history entries can be fractional.';
comment on column public.readings.measured_ppm is
  'Actual acetone ppm from a version 2 measurement diagnostic. Null for legacy readings or readings without a matching diagnostic.';

create or replace function public.save_measurement_diagnostic(
  p_device_id text, p_reading_ts timestamptz, p_firmware text, p_payload text
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  bytes bytea;
  epoch bigint;
  payload_version integer;
  measured_milli_ppm integer;
  actual_ppm numeric;
  fields integer[] := array[]::integer[];
begin
  if p_device_id is null or p_device_id !~ '^[0-9A-F]{12}$' or
     p_firmware is null or p_firmware !~ '^[0-9]+\.[0-9]{3}$' or
     p_payload is null or p_payload !~ '^([A-Za-z0-9_-]{32}|[A-Za-z0-9_-]{36})$' or
     p_reading_ts is null then
    raise exception 'Invalid measurement diagnostic' using errcode = '22023';
  end if;

  bytes := decode(translate(p_payload, '-_', '+/'), 'base64');
  payload_version := get_byte(bytes, 0);
  if payload_version <> (case when length(bytes) = 24 then 1 else 2 end)
     or get_byte(bytes, 1) > 1 then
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

  if payload_version = 2 then
    measured_milli_ppm := get_byte(bytes, 24) * 65536
                        + get_byte(bytes, 25) * 256 + get_byte(bytes, 26);
    actual_ppm := nullif(measured_milli_ppm, 16777215) / 1000.0;
  end if;

  insert into public.measurement_diagnostics (device_id, measurement_epoch, reading_ts, firmware_version, summary)
  values (p_device_id, epoch, p_reading_ts, p_firmware, jsonb_build_object(
    'version', payload_version,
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
  ) || case when actual_ppm is null then '{}'::jsonb
             else jsonb_build_object('measured_ppm', actual_ppm) end)
  on conflict (device_id, measurement_epoch) do update
    set summary = measurement_diagnostics.summary ||
        jsonb_build_object('measured_ppm', excluded.summary -> 'measured_ppm')
    where not (measurement_diagnostics.summary ? 'measured_ppm')
      and excluded.summary ? 'measured_ppm';

  if actual_ppm is not null then
    update public.readings
    set measured_ppm = actual_ppm
    where device_id = p_device_id and reading_ts = p_reading_ts and measured_ppm is null;
  end if;
end;
$$;
commit;
