-- =============================================================================
-- Offre gratuite : limite réglable par l'administration, modèles de lettres ouverts à tous.
-- -----------------------------------------------------------------------------
-- 1. L'administration de la plateforme règle le nombre de logements compris dans
--    l'offre gratuite (plans.lots_max). Le changement vaut aussitôt pour tous les
--    comptes gratuits. Baisser la limite ne retire aucun logement : les comptes
--    qui la dépassent ne peuvent simplement plus en ajouter.
-- 2. Les modèles de lettres personnalisés entrent dans l'offre gratuite
--    (décision du dirigeant, 29 novembre 2026).
-- Chaque changement de limite est tracé (qui, quand, avant, après).
-- =============================================================================
create table public.admin_journal (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid default auth.uid(),
  action     text not null,
  details    jsonb not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.admin_journal enable row level security;
revoke all on public.admin_journal from anon, authenticated;
grant select on public.admin_journal to authenticated;
grant all on public.admin_journal to service_role;
create policy admin_journal_lecture on public.admin_journal for select to authenticated using (public.est_admin_plateforme());

create function public.admin_changer_lots_gratuits(p_lots integer) returns void
language plpgsql security definer set search_path = '' as $$
declare v_avant integer;
begin
  if not public.est_admin_plateforme() then
    raise exception 'Action réservée à l''administration de la plateforme.' using errcode = '42501';
  end if;
  if p_lots is null or p_lots < 1 or p_lots > 50 then
    raise exception 'L''offre gratuite comprend entre 1 et 50 logements.' using errcode = 'GF005';
  end if;
  select lots_max into v_avant from public.plans where code = 'gratuit' for update;
  update public.plans set lots_max = p_lots where code = 'gratuit';
  insert into public.admin_journal (user_id, action, details)
  values ((select auth.uid()), 'lots_gratuits', jsonb_build_object('avant', v_avant, 'apres', p_lots));
end $$;

insert into public.plan_fonctionnalites (plan_code, fonctionnalite_code) values ('gratuit', 'modeles_personnalises') on conflict do nothing;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function public.espace_locataire(text) to anon;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;
revoke execute on function public.relances_auto_a_faire(), public.enregistrer_relance_auto(uuid) from authenticated;
