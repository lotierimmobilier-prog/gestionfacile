-- =============================================================================
-- Paiement des offres avec Stripe.
-- -----------------------------------------------------------------------------
-- Le serveur crée une session de paiement (abonnement mensuel, prix calculé par les paliers). Stripe prévient ensuite Quittancio par un message signé
-- (webhook) : le serveur vérifie la signature, puis appelle les fonctions ci-dessous, réservées à la clé de service. Chaque événement Stripe est
-- journalisé : un événement reçu deux fois ne s'applique qu'une fois. Les identifiants Stripe ne sont jamais lisibles depuis le navigateur ;
-- seul le titulaire, par une fonction, les remet au serveur pour modifier ou arrêter son propre abonnement. Code : GF230.
-- =============================================================================
create table public.stripe_evenements (
  id       text primary key check (length(id) between 1 and 200),
  type     text not null check (length(type) <= 120),
  recu_le  timestamptz not null default now()
);
alter table public.stripe_evenements enable row level security;
revoke all on public.stripe_evenements from anon, authenticated;
grant all on public.stripe_evenements to service_role;

-- true si l'événement est nouveau (à traiter), false s'il a déjà été reçu.
create function public.noter_evenement_stripe(p_id text, p_type text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.stripe_evenements (id, type) values (p_id, left(p_type, 120)) on conflict do nothing;
  return found;
end $$;

create function public.activer_offre_stripe(p_org uuid, p_plan text, p_lots integer, p_client text, p_abonnement text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.plans where code = p_plan and code <> 'gratuit') then raise exception 'Offre inconnue.' using errcode = 'GF230'; end if;
  if p_lots is null or p_lots < 1 or p_lots > 100000 then raise exception 'Nombre de logements invalide.' using errcode = 'GF230'; end if;
  if coalesce(p_client, '') !~ '^cus_[A-Za-z0-9]+$' or coalesce(p_abonnement, '') !~ '^sub_[A-Za-z0-9]+$' then raise exception 'Identifiants Stripe invalides.' using errcode = 'GF230'; end if;
  update public.abonnements set plan_code = p_plan, statut = 'actif', essai_fin = null, lots_souhaites = p_lots, offre_souhaitee = null, demande_le = null where organisation_id = p_org;
  if not found then raise exception 'Compte introuvable.' using errcode = 'GF230'; end if;
  insert into public.organisation_facturation (organisation_id, stripe_customer_id, stripe_subscription_id) values (p_org, p_client, p_abonnement)
  on conflict (organisation_id) do update set stripe_customer_id = excluded.stripe_customer_id, stripe_subscription_id = excluded.stripe_subscription_id, updated_at = now();
end $$;

-- L'abonnement Stripe est terminé (résilié, ou impayé après les relances de Stripe) : le compte repasse à l'offre gratuite, sans rien supprimer.
create function public.arreter_offre_stripe(p_abonnement text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.organisation_facturation where stripe_subscription_id = p_abonnement;
  if v_org is null then return null; end if;
  update public.abonnements set plan_code = 'gratuit', statut = 'actif', essai_fin = null, lots_souhaites = null, offre_souhaitee = null, demande_le = null where organisation_id = v_org;
  update public.organisation_facturation set stripe_subscription_id = null, updated_at = now() where organisation_id = v_org;
  return v_org;
end $$;

-- Pour le serveur, au nom du titulaire : les identifiants Stripe de SON compte, afin de modifier ou d'arrêter son abonnement.
create function public.stripe_du_compte(p_org uuid) returns table (client text, abonnement text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.est_proprietaire(p_org) then raise exception 'Seul le titulaire du compte gère l''abonnement.' using errcode = '42501'; end if;
  return query select f.stripe_customer_id, f.stripe_subscription_id from public.organisation_facturation f where f.organisation_id = p_org;
end $$;

-- Après un changement de palier réussi chez Stripe, le titulaire note le nombre de logements de sa formule.
create function public.noter_lots_abonnement(p_org uuid, p_lots integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.est_proprietaire(p_org) then raise exception 'Seul le titulaire du compte gère l''abonnement.' using errcode = '42501'; end if;
  if p_lots is null or p_lots < 1 or p_lots > 100000 then raise exception 'Nombre de logements invalide.' using errcode = 'GF230'; end if;
  update public.abonnements set lots_souhaites = p_lots where organisation_id = p_org and plan_code <> 'gratuit';
end $$;

revoke execute on function public.noter_evenement_stripe(text, text), public.activer_offre_stripe(uuid, text, integer, text, text), public.arreter_offre_stripe(text),
  public.stripe_du_compte(uuid), public.noter_lots_abonnement(uuid, integer) from public, anon, authenticated;
grant execute on function public.noter_evenement_stripe(text, text), public.activer_offre_stripe(uuid, text, integer, text, text), public.arreter_offre_stripe(text) to service_role;
grant execute on function public.stripe_du_compte(uuid), public.noter_lots_abonnement(uuid, integer) to authenticated, service_role;
