begin;

alter table public.orders
  add column if not exists items jsonb not null default '[]'::jsonb;

update public.orders
set items = jsonb_build_array(
  jsonb_build_object('service', service, 'price_naira', price_naira)
)
where jsonb_typeof(items) <> 'array'
   or items = '[]'::jsonb;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.orders'::regclass
      and conname = 'orders_items_nonempty_array'
  ) then
    alter table public.orders
      add constraint orders_items_nonempty_array
      check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0)
      not valid;
  end if;
end
$$;

alter table public.orders
  validate constraint orders_items_nonempty_array;

commit;
