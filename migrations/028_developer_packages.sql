-- ============================================================================================
-- Casa-Libre — Developer Packages, STAGE 1 (+ sandbox catch-up). Run ONCE in the SANDBOX DB
-- (AiroBase SQL editor). Idempotent: safe to run twice. No begin/commit (the editor rejects them).
-- Do NOT run on a live country DB until Stage 1 is approved.
-- ============================================================================================

-- ---------- PART A: sandbox catch-up (things the live DBs already have) ----------------------
alter table public.users               add column if not exists attribution jsonb;
alter table public.contact_link_clicks add column if not exists attribution jsonb;

create table if not exists public.newsletter_editions (
  id           uuid primary key default gen_random_uuid(),
  week         text not null check (week ~ '^\d{4}-W\d{2}$'),
  date         date not null,
  status       text not null default 'generating' check (status in ('generating', 'published', 'failed')),
  issues       jsonb not null default '[]'::jsonb,
  stories      jsonb not null default '[]'::jsonb,
  vars         jsonb,
  model        text,
  error        text,
  created_at   timestamptz not null default now(),
  published_at timestamptz
);
create unique index if not exists newsletter_editions_week_once on public.newsletter_editions (week) where status in ('generating', 'published');
create index if not exists newsletter_editions_published_idx on public.newsletter_editions (date desc) where status = 'published';
alter table public.newsletter_editions enable row level security;

-- ---------- PART B: Developer Packages, Stage 1 ----------------------------------------------

-- B1. Settings for this country (plans, prices, prepay discounts, FUNDADOR, on/off switch).
--     mode: off = nothing shows · hidden = only allow_emails see it ("quietly live") · on = public
create table if not exists public.dev_package_config (
  id           text primary key default 'default',
  mode         text not null default 'off' check (mode in ('off', 'hidden', 'on')),
  allow_emails text[] not null default '{}',
  plans        jsonb not null,
  prepay       jsonb not null,
  founding     jsonb not null,
  updated_by   text,
  updated_at   timestamptz not null default now()
);
insert into public.dev_package_config (id, mode, allow_emails, plans, prepay, founding)
values (
  'default', 'hidden', '{}',
  '[
    {"code":"proyecto","name":"Proyecto","priceUsd":149,"minMonths":1,"maxProjects":1,"maxUnits":50,"maxWhatsapp":1,"zones":0,"logoPin":false,"nearbyBox":false,"active":true},
    {"code":"destacado","name":"Destacado","priceUsd":399,"minMonths":3,"maxProjects":3,"maxUnits":150,"maxWhatsapp":3,"zones":1,"logoPin":true,"nearbyBox":true,"nearbyKm":2,"active":true},
    {"code":"lanzamiento","name":"Lanzamiento","priceUsd":999,"minMonths":3,"maxProjects":5,"maxUnits":400,"maxWhatsapp":5,"zones":2,"logoPin":true,"nearbyBox":true,"nearbyKm":2,"active":false,"comingSoon":true}
  ]'::jsonb,
  '[{"months":1,"pct":0},{"months":6,"pct":10},{"months":12,"pct":15}]'::jsonb,
  '{"code":"FUNDADOR","pct":50,"months":3,"minTerm":6,"perCountry":10,"badgeMonths":12,"active":true}'::jsonb
)
on conflict (id) do nothing;

-- B2. Developers: a normal Casa-Libre account (users) turned into a developer by "Soy desarrollador".
create table if not exists public.developers (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.users(id) on delete cascade,
  slug            text unique,
  brand           text not null,
  legal_name      text,
  tax_id          text,
  logo_url        text,
  about           text,
  website         text,
  founded_year    int,
  contact_email   text,
  sales_whatsapp  text[] not null default '{}',
  wa_rotation     int not null default 0,
  status          text not null default 'pending' check (status in ('pending', 'approved', 'needs_changes', 'rejected', 'suspended')),
  review_note     text,
  reviewed_by     text,
  reviewed_at     timestamptz,
  founding        boolean not null default false,
  founding_until  timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create unique index if not exists developers_user_once on public.developers (user_id);
create index if not exists developers_status_idx on public.developers (status, created_at desc);

-- B3. Subscriptions (plan, term, coupon, Stripe or bank invoice). At most one open subscription per developer.
create table if not exists public.dev_subscriptions (
  id                      uuid primary key default gen_random_uuid(),
  developer_id            uuid not null references public.developers(id) on delete cascade,
  plan_code               text not null check (plan_code in ('proyecto', 'destacado', 'lanzamiento')),
  term_months             int  not null default 1 check (term_months in (1, 6, 12)),
  coupon_code             text,
  payment_method          text not null default 'card' check (payment_method in ('card', 'bank')),
  status                  text not null default 'incomplete' check (status in ('incomplete', 'active', 'past_due', 'canceling', 'canceled')),
  zone                    text,
  zone_city               text,
  quote                   jsonb,
  current_period_start    timestamptz,
  current_period_end      timestamptz,
  commitment_end          timestamptz,
  cancel_at_period_end    boolean not null default false,
  canceled_at             timestamptz,
  past_due_since          timestamptz,
  extras_off_at           timestamptz,
  stripe_customer_id      text,
  stripe_subscription_id  text,
  stripe_schedule_id      text,
  stripe_checkout_id      text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create unique index if not exists dev_subscriptions_one_open on public.dev_subscriptions (developer_id) where status in ('incomplete', 'active', 'past_due', 'canceling');
create index if not exists dev_subscriptions_status_idx on public.dev_subscriptions (status);
create index if not exists dev_subscriptions_stripe_idx on public.dev_subscriptions (stripe_subscription_id);

-- B4. Invoices (Stripe invoices mirrored + bank-transfer invoices made by the team).
create table if not exists public.dev_invoices (
  id                 uuid primary key default gen_random_uuid(),
  developer_id       uuid not null references public.developers(id) on delete cascade,
  subscription_id    uuid references public.dev_subscriptions(id) on delete set null,
  number             text,
  kind               text not null default 'stripe' check (kind in ('stripe', 'bank')),
  amount_usd         numeric(10, 2) not null,
  status             text not null default 'open' check (status in ('open', 'paid', 'void', 'failed')),
  period_start       timestamptz,
  period_end         timestamptz,
  due_at             timestamptz,
  paid_at            timestamptz,
  stripe_invoice_id  text,
  hosted_url         text,
  pdf_url            text,
  note               text,
  created_by         text,
  created_at         timestamptz not null default now()
);
create index if not exists dev_invoices_dev_idx on public.dev_invoices (developer_id, created_at desc);
create unique index if not exists dev_invoices_stripe_once on public.dev_invoices (stripe_invoice_id) where stripe_invoice_id is not null;

-- B5. Stripe webhook events already handled (idempotency).
create table if not exists public.dev_stripe_events (
  id            text primary key,
  type          text,
  processed_at  timestamptz not null default now()
);

-- B6. Projects (each waits for team review before it goes live).
create table if not exists public.projects (
  id             uuid primary key default gen_random_uuid(),
  developer_id   uuid not null references public.developers(id) on delete cascade,
  slug           text not null,
  name           text not null,
  city           text not null,
  city_slug      text not null,
  zone           text,
  address        text,
  latitude       double precision,
  longitude      double precision,
  stage          text not null default 'preventa' check (stage in ('preventa', 'construccion', 'entrega_inmediata')),
  delivery_date  date,
  price_from     numeric(16, 2),
  price_to       numeric(16, 2),
  currency       text,
  description    text,
  amenities      text[] not null default '{}',
  photos         jsonb not null default '[]'::jsonb,
  renders        jsonb not null default '[]'::jsonb,
  brochure_url   text,
  video_url      text,
  status         text not null default 'draft' check (status in ('draft', 'pending_review', 'approved', 'rejected', 'suspended')),
  review_note    text,
  reviewed_by    text,
  reviewed_at    timestamptz,
  submitted_at   timestamptz,
  published_at   timestamptz,
  views          int not null default 0,
  brochure_downloads int not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create unique index if not exists projects_city_slug_once on public.projects (city_slug, slug);
create index if not exists projects_dev_idx on public.projects (developer_id);
create index if not exists projects_live_idx on public.projects (status, city_slug) where status = 'approved';

-- B7. Units are normal listings: properties rows linked to their project.
alter table public.properties add column if not exists project_id        uuid references public.projects(id) on delete set null;
alter table public.properties add column if not exists developer_id      uuid references public.developers(id) on delete set null;
alter table public.properties add column if not exists unit_availability text;
alter table public.properties add column if not exists unit_label        text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'properties_unit_availability_chk') then
    alter table public.properties add constraint properties_unit_availability_chk check (unit_availability is null or unit_availability in ('available', 'reserved', 'sold'));
  end if;
end $$;
create index if not exists properties_project_idx on public.properties (project_id) where project_id is not null;

-- B8. WhatsApp enquiries (every tap counted: project, unit, number used, where it came from).
create table if not exists public.dev_enquiries (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.projects(id) on delete cascade,
  property_id   uuid references public.properties(id) on delete set null,
  developer_id  uuid references public.developers(id) on delete set null,
  whatsapp_to   text,
  source        text,
  platform      text not null default 'web' check (platform in ('web', 'app')),
  visitor_hash  text,
  created_at    timestamptz not null default now()
);
create index if not exists dev_enquiries_project_idx on public.dev_enquiries (project_id, created_at desc);
create index if not exists dev_enquiries_dev_idx on public.dev_enquiries (developer_id, created_at desc);

-- B9. Service role only (website + admin use the secret key); no anon access.
alter table public.dev_package_config enable row level security;
alter table public.developers         enable row level security;
alter table public.dev_subscriptions  enable row level security;
alter table public.dev_invoices       enable row level security;
alter table public.dev_stripe_events  enable row level security;
alter table public.projects           enable row level security;
alter table public.dev_enquiries      enable row level security;

-- Make the API see the new tables/columns right away.
notify pgrst, 'reload schema';
