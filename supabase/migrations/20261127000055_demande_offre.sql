-- Choisir son nombre de logements : le titulaire du compte enregistre l'offre voulue et le nombre de logements souhaités. Le prix se calcule
-- avec les paliers (table paliers_tarifs) ; tant que le paiement en ligne n'est pas ouvert, l'administration voit la demande et active l'offre.
-- Rien ne change dans les droits du compte tant que l'administration n'a pas accepté. Code : GF005.
alter table public.abonnements
  add column lots_souhaites  integer check (lots_souhaites between 1 and 100000),
  add column offre_souhaitee text references public.plans (code),
  add column demande_le      timestamptz;

create function public.demander_offre(p_org uuid, p_plan text, p_lots integer) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actuel public.plans; v_voulu public.plans;
begin
  if not private.est_proprietaire(p_org) then raise exception 'Seul le titulaire du compte peut choisir l''offre.' using errcode = '42501'; end if;
  select p.* into v_actuel from public.abonnements a join public.plans p on p.code = a.plan_code where a.organisation_id = p_org;
  select * into v_voulu from public.plans where code = p_plan;
  if v_actuel.code is null or v_voulu.code is null then raise exception 'Offre inconnue.' using errcode = 'GF005'; end if;
  -- On reste dans sa famille : un particulier ne demande pas l'offre des agences, et on ne « demande » pas une offre inférieure (on résilie).
  if v_voulu.edition <> v_actuel.edition or v_voulu.ordre < v_actuel.ordre or v_voulu.code = 'gratuit' then
    raise exception 'Cette offre n''est pas proposée pour ce compte.' using errcode = 'GF005';
  end if;
  if p_lots is null or p_lots < 1 or p_lots > 100000 then raise exception 'Indiquez un nombre de logements entre 1 et 100 000.' using errcode = 'GF005'; end if;
  update public.abonnements set offre_souhaitee = p_plan, lots_souhaites = p_lots, demande_le = now() where organisation_id = p_org;
end $$;

create function public.annuler_demande_offre(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.est_proprietaire(p_org) then raise exception 'Seul le titulaire du compte peut choisir l''offre.' using errcode = '42501'; end if;
  update public.abonnements set offre_souhaitee = null, lots_souhaites = null, demande_le = null where organisation_id = p_org;
end $$;

-- La demande s'efface quand l'administration change l'offre, et quand le titulaire résilie.
create or replace function public.resilier_abonnement(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.est_proprietaire(p_org) then raise exception 'Seul le titulaire du compte peut résilier l''abonnement.' using errcode = '42501'; end if;
  if exists (select 1 from public.abonnements where organisation_id = p_org and plan_code = 'gratuit') then
    raise exception 'Ce compte est déjà sur l''offre gratuite : il n''y a rien à résilier.' using errcode = 'GF005';
  end if;
  update public.abonnements set plan_code = 'gratuit', statut = 'actif', essai_fin = null, offre_souhaitee = null, lots_souhaites = null, demande_le = null where organisation_id = p_org;
  if not found then raise exception 'Compte introuvable.' using errcode = 'GF005'; end if;
end $$;

create function public.admin_demandes_offre() returns table (organisation_id uuid, nom text, plan_code text, offre_souhaitee text, lots_souhaites integer, demande_le timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_admin_plateforme() then raise exception 'Action réservée à l''administration de la plateforme.' using errcode = '42501'; end if;
  return query select a.organisation_id, o.nom, a.plan_code, a.offre_souhaitee, a.lots_souhaites, a.demande_le
    from public.abonnements a join public.organisations o on o.id = a.organisation_id where a.offre_souhaitee is not null order by a.demande_le;
end $$;

revoke execute on function public.demander_offre(uuid, text, integer), public.annuler_demande_offre(uuid), public.admin_demandes_offre() from public, anon;
grant execute on function public.demander_offre(uuid, text, integer), public.annuler_demande_offre(uuid), public.admin_demandes_offre() to authenticated, service_role;

-- Quand l'administration active une offre, la demande est traitée : elle disparaît.
create or replace function public.admin_changer_offre(p_org uuid, p_plan text, p_statut public.abonnement_statut, p_essai_fin date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_admin_plateforme() then
    raise exception 'Action réservée à l''administration de la plateforme.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.plans where code = p_plan) then
    raise exception 'Offre inconnue.' using errcode = 'GF005';
  end if;
  if p_statut = 'essai' and p_essai_fin is null then
    raise exception 'Un essai a une date de fin.' using errcode = 'GF005';
  end if;
  update public.abonnements
     set plan_code = p_plan, statut = p_statut, essai_fin = case when p_statut = 'essai' then p_essai_fin end,
         offre_souhaitee = null, lots_souhaites = null, demande_le = null
   where organisation_id = p_org;
  if not found then
    raise exception 'Compte introuvable.' using errcode = 'GF005';
  end if;
end $$;
