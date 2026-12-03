-- Casa-Libre — property-page ads v2: a WhatsApp button next to "Visitar sitio", which button was
-- clicked, and CasaLimpia's own setup (their request, 2026-12-03). Country DB, after 031.
-- Run in the SANDBOX DB first. Idempotent. No begin/commit (the AiroBase SQL editor rejects them).
-- The website works without it: ads just show without the WhatsApp button.

-- WhatsApp button: a full https://wa.me/<number>?text=<ready message> link.
alter table public.ad_campaigns add column if not exists whatsapp_url text;

-- Which button a click was on ('whatsapp' | 'site'); empty for views.
alter table public.ad_events add column if not exists target text;
do $$ begin
  alter table public.ad_events add constraint ad_events_target_check check (target is null or target in ('whatsapp', 'site'));
exception when duplicate_object then null; end $$;

-- Daily totals for Ads → Performance, now split by button (target is the last column).
do $$
declare q text := $v$
  select ad_id,
         (created_at at time zone 'UTC')::date as day,
         kind,
         coalesce(placement, '') as placement,
         coalesce(city, '')      as city,
         coalesce(barrio, '')    as barrio,
         count(*)::int                     as events,
         count(distinct visitor_hash)::int as visitors,
         coalesce(target, '')    as target
  from public.ad_events
  group by 1, 2, 3, 4, 5, 6, 9 $v$;
begin
  begin
    execute 'create or replace view public.ad_stats_daily with (security_invoker = on) as ' || q;
  exception when others then
    execute 'create or replace view public.ad_stats_daily as ' || q;
  end;
  begin execute 'revoke all on public.ad_stats_daily from anon'; exception when others then null; end;
  begin execute 'revoke all on public.ad_stats_daily from authenticated'; exception when others then null; end;
end $$;

-- CasaLimpia (Paraguay): their 7 cities, WhatsApp first, their website second, partner-card text.
-- Only touches the seeded row, and only once (skipped when it already has a WhatsApp link).
update public.ad_campaigns set
  name         = 'CasaLimpia — Gran Asunción (7 ciudades)',
  target_mode  = 'areas',
  target_areas = '[{"city":"Asunción","barrio":""},{"city":"Fernando de la Mora","barrio":""},{"city":"Lambaré","barrio":""},{"city":"Limpio","barrio":""},{"city":"Luque","barrio":""},{"city":"Mariano Roque Alonso","barrio":""},{"city":"San Lorenzo","barrio":""}]'::jsonb,
  label        = 'Socio fundador · Limpieza',
  title        = 'CasaLimpia',
  body         = 'Un solo proveedor para dejar el depto listo entre un inquilino y otro. Reporte con fotos para adjuntar al acta de entrega.',
  cta_label    = 'Visitar sitio',
  label_en     = 'Founding partner · Cleaning',
  title_en     = 'CasaLimpia',
  body_en      = 'One provider to get the apartment ready between tenants. Photo report to attach to the handover record.',
  cta_label_en = 'Visit website',
  link_url     = 'https://casa-limpia.com.py',
  whatsapp_url = 'https://wa.me/595972993999?text=Hola%20Casa%20Limpia%2C%20los%20encontr%C3%A9%20en%20Casa-Libre%20y%20quiero%20consultar%20por%20una%20limpieza',
  image_url    = null,
  logo_url     = '/casa-limpia/logo-full.svg',
  updated_by   = 'migration 032',
  updated_at   = now()
where id = '6b1f5f2e-8c0e-4a51-9a2e-ca5a11a0c001' and whatsapp_url is null;

notify pgrst, 'reload schema';
