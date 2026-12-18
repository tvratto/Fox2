begin;

alter table public.calibration_snapshots alter column uploaded_by drop not null;
revoke insert on public.calibration_snapshots from authenticated;
revoke insert (device_id, firmware_version, calibrated_at_local, curve_start_second, interval_ms, points, payload)
  on public.calibration_snapshots from authenticated;
drop policy "Operators can upload calibration snapshots" on public.calibration_snapshots;

create function public.calibration_uint(raw bytea, start_at integer, size_bytes integer)
returns bigint language sql immutable strict set search_path = '' as $$
  select sum(pg_catalog.get_byte(raw, start_at + n)::bigint << ((size_bytes - n - 1) * 8))
  from pg_catalog.generate_series(0, size_bytes - 1) n
$$;
revoke all on function public.calibration_uint(bytea, integer, integer) from public, anon, authenticated;

create function public.calibration_voltage(bits bigint)
returns double precision language plpgsql immutable strict set search_path = '' as $$
declare
  exponent integer := ((bits >> 23) & 255)::integer;
  fraction bigint := bits & 8388607;
begin
  if (bits >> 31) <> 0 or exponent = 255 or bits = 0 then
    raise exception 'Invalid calibration voltage' using errcode = '22023';
  end if;
  if exponent = 0 then
    return fraction * power(2::double precision, -149);
  end if;
  return (8388608 + fraction) * power(2::double precision, exponent - 150);
end
$$;
revoke all on function public.calibration_voltage(bigint) from public, anon, authenticated;

create function public.save_calibration_tap(calibration_link text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  raw bytea;
  payload_end integer;
  crc bigint := 4294967295;
  pos integer := 13;
  name text;
  firmware bigint;
  device text;
  calibrated bigint;
  measured bigint;
  trace bigint;
  point_firmware bigint;
  duration integer;
  sample_count integer;
  voltage integer;
  sample_index integer;
  has_exposure boolean;
  curve jsonb;
  points jsonb := '{}'::jsonb;
begin
  if calibration_link is null or length(calibration_link) not between 214 and 524
      or calibration_link !~ '^[A-Za-z0-9_-]+$' then
    raise exception 'Invalid calibration link' using errcode = '22023';
  end if;
  raw := decode(translate(calibration_link, '-_', '+/') ||
    repeat('=', (4 - length(calibration_link) % 4) % 4), 'base64');
  if translate(encode(raw, 'base64'), E'+/=\n', '-_') <> calibration_link then
    raise exception 'Invalid calibration link' using errcode = '22023';
  end if;
  payload_end := length(raw) - 4;
  for i in 0..(payload_end - 1) loop
    crc := crc # get_byte(raw, i)::bigint;
    for j in 1..8 loop
      crc := (crc >> 1) # (case when (crc & 1) = 1 then 3988292384 else 0 end);
    end loop;
  end loop;
  if (crc # 4294967295) <> public.calibration_uint(raw, payload_end, 4) or get_byte(raw, 0) <> 1 then
    raise exception 'Invalid or incomplete calibration link' using errcode = '22023';
  end if;

  device := upper(encode(substring(raw from 2 for 6), 'hex'));
  firmware := public.calibration_uint(raw, 7, 2);
  calibrated := public.calibration_uint(raw, 9, 4);
  if device = '000000000000' or firmware = 0 or calibrated < 1672531200 then
    raise exception 'Invalid calibration device or date' using errcode = '22023';
  end if;

  foreach name in array array['A','B','C','D'] loop
    if pos + 24 > payload_end then
      raise exception 'Incomplete calibration point' using errcode = '22023';
    end if;
    trace := public.calibration_uint(raw, pos, 4);
    measured := public.calibration_uint(raw, pos + 4, 4);
    point_firmware := public.calibration_uint(raw, pos + 8, 2);
    duration := public.calibration_uint(raw, pos + 10, 2);
    sample_count := 5 + (duration + 999) / 1000;
    if trace = 0 or measured not between 1672531200 and calibrated or point_firmware = 0
        or duration not between 1000 and 30000 or pos + 24 + sample_count * 2 > payload_end then
      raise exception 'Invalid calibration point' using errcode = '22023';
    end if;
    curve := '[]'::jsonb;
    has_exposure := false;
    for sample_index in 0..(sample_count - 1) loop
      voltage := public.calibration_uint(raw, pos + 24 + sample_index * 2, 2);
      if voltage <> 65535 and voltage > 4095 then
        raise exception 'Invalid calibration curve' using errcode = '22023';
      end if;
      curve := curve || jsonb_build_array(nullif(voltage, 65535));
      has_exposure := has_exposure or (sample_index >= 5 and voltage <> 65535);
    end loop;
    if not has_exposure then
      raise exception 'Missing calibration exposure' using errcode = '22023';
    end if;
    points := points || jsonb_build_object(name, jsonb_build_object(
      'trace_id', trace,
      'measured_at_local', to_timestamp(measured) at time zone 'UTC',
      'firmware_version', (point_firmware / 1000)::text || '.' || lpad((point_firmware % 1000)::text, 3, '0'),
      'exposure_duration_ms', duration,
      'value_mv', public.calibration_voltage(public.calibration_uint(raw, pos + 12, 4)),
      'baseline_mv', public.calibration_voltage(public.calibration_uint(raw, pos + 16, 4)),
      'endpoint_mv', public.calibration_voltage(public.calibration_uint(raw, pos + 20, 4)),
      'curve_mv', curve));
    pos := pos + 24 + sample_count * 2;
  end loop;
  if pos <> payload_end then
    raise exception 'Extra calibration data' using errcode = '22023';
  end if;

  insert into public.calibration_snapshots
    (device_id, firmware_version, calibrated_at_local, curve_start_second, interval_ms, points, payload, uploaded_by)
  values (device, (firmware / 1000)::text || '.' || lpad((firmware % 1000)::text, 3, '0'),
          to_timestamp(calibrated) at time zone 'UTC', -5, 1000, points, calibration_link, null)
  on conflict (payload) do nothing;
  return found;
end
$$;
revoke all on function public.save_calibration_tap(text) from public;
grant execute on function public.save_calibration_tap(text) to anon, authenticated;

commit;
