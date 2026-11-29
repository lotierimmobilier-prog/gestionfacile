-- Résiliation par le titulaire : le compte repasse à l'offre gratuite, sans rien supprimer. Les données restent là ; ce qui dépasse la
-- limite de l'offre gratuite ne peut plus être ajouté, et les options de l'ancienne offre cessent. Le titulaire peut reprendre une offre plus tard.
-- Seul le titulaire la demande. Code : GF005.
create function public.resilier_abonnement(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.est_proprietaire(p_org) then raise exception 'Seul le titulaire du compte peut résilier l''abonnement.' using errcode = '42501'; end if;
  if exists (select 1 from public.abonnements where organisation_id = p_org and plan_code = 'gratuit') then
    raise exception 'Ce compte est déjà sur l''offre gratuite : il n''y a rien à résilier.' using errcode = 'GF005';
  end if;
  update public.abonnements set plan_code = 'gratuit', statut = 'actif', essai_fin = null where organisation_id = p_org;
  if not found then raise exception 'Compte introuvable.' using errcode = 'GF005'; end if;
end $$;
revoke execute on function public.resilier_abonnement(uuid) from public, anon;
grant execute on function public.resilier_abonnement(uuid) to authenticated, service_role;
