create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  customer_name text not null,
  customer_whatsapp text not null,
  service text not null,
  price_naira integer not null check (price_naira > 0),
  items jsonb not null
    constraint orders_items_nonempty_array
    check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0),
  details text not null,
  status text not null default 'Awaiting Payment'
    check (status in (
      'Awaiting Payment',
      'Receipt Submitted',
      'Payment Verification Pending',
      'Payment Approved',
      'Payment Rejected',
      'Design In Progress',
      'Completed'
    )),
  access_token_hash text not null,
  receipt_path text,
  reference_files jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.portfolio (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category text not null check (category in (
    'Flyer Designs',
    'Logo Designs',
    'Business Advertisements',
    'Birthday Designs',
    'Banners and Social Media Designs',
    'Other Creative Works'
  )),
  storage_path text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.site_settings (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table public.orders enable row level security;
alter table public.portfolio enable row level security;
alter table public.site_settings enable row level security;
revoke all on public.orders from anon, authenticated;
revoke all on public.portfolio from anon, authenticated;
revoke all on public.site_settings from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('receipts', 'receipts', false, 5242880, array['image/jpeg', 'image/png', 'application/pdf']),
  ('references', 'references', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('portfolio', 'portfolio', true, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
