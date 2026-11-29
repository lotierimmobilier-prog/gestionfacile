-- =============================================================================
-- Alerte « un paiement est arrivé » : le bailleur est prévenu par e-mail, une fois par nuit, des paiements enregistrés
-- (à la main, par rapprochement ou par la banque). Toutes les offres ; désactivable. Les paiements existants sont réputés annoncés.
-- =============================================================================

create table public.paiements_annonces (
  paiement_id uuid primary key references public.paiements (id) on delete cascade,
  annonce_le  timestamptz not null default now()
);
insert into public.paiements_annonces (paiement_id) select id from public.paiements;
alter table public.paiements_annonces enable row level security;
revoke all on public.paiements_annonces from anon, authenticated;
grant all on public.paiements_annonces to service_role;

-- Réglage : actif par défaut (pas de ligne = actif). Une ligne dédiée, pour ne pas toucher aux envois au locataire.
create table public.reglages_alertes (
  organisation_id  uuid primary key references public.organisations (id) on delete cascade,
  prevenir_paiement boolean not null default true,
  updated_by       uuid default auth.uid(),
  updated_at       timestamptz not null default now()
);
create trigger reglages_alertes_journal after insert or update on public.reglages_alertes for each row execute function private.journaliser();
alter table public.reglages_alertes enable row level security;
revoke all on public.reglages_alertes from anon, authenticated;
grant select on public.reglages_alertes to authenticated;
grant all on public.reglages_alertes to service_role;
create policy reglages_alertes_lecture on public.reglages_alertes for select to authenticated using (private.peut_lire(organisation_id));

create function public.regler_alerte_paiement(p_org uuid, p_actif boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  insert into public.reglages_alertes (organisation_id, prevenir_paiement) values (p_org, coalesce(p_actif, true))
  on conflict (organisation_id) do update set prevenir_paiement = excluded.prevenir_paiement, updated_by = (select auth.uid()), updated_at = now();
end $$;

-- Paiements à annoncer : loyers et dépôts réels, non annulés, pas encore annoncés, d'un compte qui n'a pas désactivé l'alerte.
create function public.paiements_a_annoncer() returns table (paiement_id uuid, organisation_id uuid, bail_id uuid, montant_cents integer, date_paiement date, objet text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.organisation_id, p.bail_id, p.montant_cents, p.date_paiement, p.objet
    from public.paiements p
    join public.baux b on b.id = p.bail_id and not b.est_demo
   where p.annule_le is null
     and not exists (select 1 from public.paiements_annonces a where a.paiement_id = p.id)
     and coalesce((select r.prevenir_paiement from public.reglages_alertes r where r.organisation_id = p.organisation_id), true)
   order by p.organisation_id, p.created_at
   limit 500
$$;

create function public.marquer_paiements_annonces(p_ids uuid[]) returns void
language sql security definer set search_path = '' as $$
  insert into public.paiements_annonces (paiement_id) select unnest(p_ids) on conflict do nothing
$$;

revoke execute on function public.regler_alerte_paiement(uuid, boolean), public.paiements_a_annoncer(), public.marquer_paiements_annonces(uuid[]) from public, anon, authenticated;
grant execute on function public.regler_alerte_paiement(uuid, boolean) to authenticated, service_role;
grant execute on function public.paiements_a_annoncer(), public.marquer_paiements_annonces(uuid[]) to service_role;
