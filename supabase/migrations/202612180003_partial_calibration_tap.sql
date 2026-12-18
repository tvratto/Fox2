begin;

alter table public.calibration_snapshots alter column calibrated_at_local drop not null;

create or replace function public.save_calibration_tap(calibration_link text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  raw bytea;
  payload_end integer;
  format_version integer;
  voltage_bits bigint;
  coefficient double precision;
  baseline double precision;
  endpoint double precision;
  has_coefficient boolean := false;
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
  if calibration_link is null or length(calibration_link) not between 151 and 524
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
  format_version := get_byte(raw, 0);
  if (crc # 4294967295) <> public.calibration_uint(raw, payload_end, 4) or format_version not in (1, 2) then
    raise exception 'Invalid or incomplete calibration link' using errcode = '22023';
  end if;

  device := upper(encode(substring(raw from 2 for 6), 'hex'));
  firmware := public.calibration_uint(raw, 7, 2);
  calibrated := public.calibration_uint(raw, 9, 4);
  if device = '000000000000' or firmware = 0
      or (calibrated < 1672531200 and not (format_version = 2 and calibrated = 0)) then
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
    if format_version = 2 and duration = 0 then
      if trace <> 0 or measured <> 0 or point_firmware <> 0 then
        raise exception 'Invalid missing calibration trace' using errcode = '22023';
      end if;
      curve := null;
      sample_count := 0;
    else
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
    end if;

    voltage_bits := public.calibration_uint(raw, pos + 12, 4);
    coefficient := case when format_version = 2 and voltage_bits = 2143289344 then null
      else public.calibration_voltage(voltage_bits) end;
    voltage_bits := public.calibration_uint(raw, pos + 16, 4);
    baseline := case when format_version = 2 and voltage_bits = 2143289344 then null
      else public.calibration_voltage(voltage_bits) end;
    voltage_bits := public.calibration_uint(raw, pos + 20, 4);
    endpoint := case when format_version = 2 and voltage_bits = 2143289344 then null
      else public.calibration_voltage(voltage_bits) end;
    has_coefficient := has_coefficient or coefficient is not null;
    points := points || jsonb_build_object(name, jsonb_build_object(
      'trace_id', nullif(trace, 0),
      'measured_at_local', to_timestamp(nullif(measured, 0)) at time zone 'UTC',
      'firmware_version', case when point_firmware <> 0 then
        (point_firmware / 1000)::text || '.' || lpad((point_firmware % 1000)::text, 3, '0') end,
      'exposure_duration_ms', nullif(duration, 0),
      'value_mv', coefficient, 'baseline_mv', baseline, 'endpoint_mv', endpoint,
      'curve_mv', curve));
    pos := pos + 24 + sample_count * 2;
  end loop;
  if pos <> payload_end or not has_coefficient then
    raise exception 'Invalid calibration data' using errcode = '22023';
  end if;

  insert into public.calibration_snapshots
    (device_id, firmware_version, calibrated_at_local, curve_start_second, interval_ms, points, payload, uploaded_by)
  values (device, (firmware / 1000)::text || '.' || lpad((firmware % 1000)::text, 3, '0'),
          to_timestamp(nullif(calibrated, 0)) at time zone 'UTC', -5, 1000, points, calibration_link, null)
  on conflict (payload) do nothing;
  return found;
end
$$;
commit;
