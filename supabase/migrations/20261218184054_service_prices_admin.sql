-- Configurable indicative service prices and per-size deposit amounts managed
-- from the admin panel (/admin/precios).
--
-- * One row per `size_bucket` (`pequeno`, `mediano`, `grande`).
-- * Three display modes:
--     - `fixed`: single price (`min_price_ars`, `max_price_ars` is null)
--     - `range`: price range (`min_price_ars` < `max_price_ars`)
--     - `from`:  "Desde" price (`min_price_ars`, `max_price_ars` is null)
-- * Each size also stores its editable `deposit_ars`. Updating prices via
--   `admin_update_service_prices` keeps `business_settings.deposit_amounts_ars`
--   synchronized in the same transaction so all existing deposit RPCs
--   (`deposit_amount_for`, `admin_confirm_deposit`, `get_upload_context`,
--   `get_appointment_status`, `admin_create_appointment`) immediately use the
--   updated amounts.
-- * Publicly readable (needed by the landing page and booking flow); writes are
--   restricted strictly to the `admin_update_service_prices` SECURITY DEFINER
--   RPC, which checks `is_admin()`.

create type price_display_mode as enum ('fixed', 'range', 'from');

create table service_prices (
  size_bucket size_bucket primary key,
  display_mode price_display_mode not null default 'range',
  min_price_ars int not null check (min_price_ars > 0 and min_price_ars <= 10000000),
  max_price_ars int check (
    max_price_ars is null or (max_price_ars > 0 and max_price_ars <= 10000000)
  ),
  deposit_ars int not null check (deposit_ars > 0 and deposit_ars <= 10000000),
  updated_at timestamptz not null default now(),
  constraint service_prices_mode_bounds check (
    (display_mode = 'range' and max_price_ars is not null and max_price_ars > min_price_ars)
    or (display_mode in ('fixed', 'from') and max_price_ars is null)
  )
);

-- Seed the three sizes preserving any existing deposit_amounts_ars configured
-- in business_settings, with the confirmed business defaults as fallback.
insert into service_prices (size_bucket, display_mode, min_price_ars, max_price_ars, deposit_ars)
values
  (
    'pequeno',
    'range',
    30000,
    40000,
    coalesce(
      (select (deposit_amounts_ars ->> 'pequeno')::int from business_settings where id = true),
      15000
    )
  ),
  (
    'mediano',
    'range',
    40000,
    50000,
    coalesce(
      (select (deposit_amounts_ars ->> 'mediano')::int from business_settings where id = true),
      20000
    )
  ),
  (
    'grande',
    'range',
    60000,
    70000,
    coalesce(
      (select (deposit_amounts_ars ->> 'grande')::int from business_settings where id = true),
      30000
    )
  )
on conflict (size_bucket) do nothing;

alter table service_prices enable row level security;

create policy service_prices_public_read on service_prices
  for select to anon, authenticated using (true);

revoke all on service_prices from public, anon, authenticated;
grant select on service_prices to anon, authenticated;

-- ---------------------------------------------------------------------
-- Admin RPC: atomically updates all three sizes and keeps
-- business_settings.deposit_amounts_ars in sync.
--
-- Expected payload (`p_items`): JSON array of 3 objects (one per size_bucket):
--   [
--     {
--       "size_bucket": "pequeno",
--       "display_mode": "range",
--       "min_price_ars": 30000,
--       "max_price_ars": 40000,
--       "deposit_ars": 15000
--     },
--     ...
--   ]
-- ---------------------------------------------------------------------
create or replace function admin_update_service_prices(p_items jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_size size_bucket;
  v_mode price_display_mode;
  v_min int;
  v_max int;
  v_deposit int;
  v_seen size_bucket[] := array[]::size_bucket[];
  v_deposits jsonb;
begin
  if not is_admin() then
    raise exception 'NOT_AUTHORIZED' using errcode = 'P0001';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) <> 3 then
    raise exception 'INVALID_PRICES_PAYLOAD' using errcode = 'P0001';
  end if;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    begin
      v_size := (v_item ->> 'size_bucket')::size_bucket;
      v_mode := (v_item ->> 'display_mode')::price_display_mode;
      v_min := (v_item ->> 'min_price_ars')::int;
      v_max := case
        when v_item ->> 'max_price_ars' is null or v_item ->> 'max_price_ars' = ''
          then null
        else (v_item ->> 'max_price_ars')::int
      end;
      v_deposit := (v_item ->> 'deposit_ars')::int;
    exception when others then
      raise exception 'INVALID_PRICES_PAYLOAD' using errcode = 'P0001';
    end;

    if v_size is null or v_mode is null or v_min is null or v_deposit is null then
      raise exception 'INVALID_PRICES_PAYLOAD' using errcode = 'P0001';
    end if;

    if v_size = any(v_seen) then
      raise exception 'DUPLICATE_SIZE_BUCKET' using errcode = 'P0001';
    end if;
    v_seen := array_append(v_seen, v_size);

    if v_min <= 0 or v_min > 10000000 then
      raise exception 'INVALID_PRICE_AMOUNT' using errcode = 'P0001';
    end if;

    if v_deposit <= 0 or v_deposit > 10000000 then
      raise exception 'INVALID_DEPOSIT_AMOUNT' using errcode = 'P0001';
    end if;

    if v_mode = 'range' then
      if v_max is null or v_max <= v_min or v_max > 10000000 then
        raise exception 'INVALID_PRICE_RANGE' using errcode = 'P0001';
      end if;
    else
      v_max := null;
    end if;

    insert into service_prices (size_bucket, display_mode, min_price_ars, max_price_ars, deposit_ars, updated_at)
    values (v_size, v_mode, v_min, v_max, v_deposit, now())
    on conflict (size_bucket) do update
      set display_mode = excluded.display_mode,
          min_price_ars = excluded.min_price_ars,
          max_price_ars = excluded.max_price_ars,
          deposit_ars = excluded.deposit_ars,
          updated_at = now();
  end loop;

  -- Synchronize business_settings.deposit_amounts_ars in the same transaction.
  select jsonb_object_agg(size_bucket::text, deposit_ars)
    into v_deposits
    from service_prices;

  update business_settings
     set deposit_amounts_ars = v_deposits,
         updated_at = now()
   where id = true;
end;
$$;

revoke all on function admin_update_service_prices(jsonb)
  from public, anon, authenticated;
grant execute on function admin_update_service_prices(jsonb) to authenticated;

-- Ask PostgREST to reload its schema cache so the new table and RPC are
-- immediately visible when applied via `migration up` or `db push`.
notify pgrst, 'reload schema';
