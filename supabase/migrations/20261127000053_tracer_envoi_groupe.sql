-- Appels de loyer lancés à la main : la trace d'un envoi groupé (quittance + appel de loyer) s'écrit comme les autres envois,
-- par la fonction qui vérifie que l'échéance appartient bien à la location. Code : GF090.
create or replace function public.tracer_envoi(p_bail uuid, p_nature text, p_reference uuid, p_destinataire text, p_objet text, p_reussi boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_id uuid;
begin
  select organisation_id into v_org from public.baux where id = p_bail;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if p_nature not in ('quittance', 'relance', 'avis', 'espace', 'document', 'revision', 'decompte', 'groupe')
     or p_nature in ('quittance', 'avis', 'groupe') and not exists (select 1 from public.echeances where id = p_reference and bail_id = p_bail)
     or p_nature = 'relance' and not exists (select 1 from public.relances where id = p_reference and bail_id = p_bail)
     or p_nature = 'espace' and p_reference <> p_bail
     or p_nature = 'document' and not exists (select 1 from public.documents where id = p_reference and bail_id = p_bail and visible_locataire)
     or p_nature = 'revision' and not exists (select 1 from public.revisions where id = p_reference and bail_id = p_bail)
     or p_nature = 'decompte' and not exists (select 1 from public.departs where id = p_reference and bail_id = p_bail) then
    raise exception 'Ce document n''appartient pas à cette location.' using errcode = 'GF090';
  end if;
  if lower(btrim(p_destinataire)) !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'L''adresse e-mail du destinataire n''est pas valable.' using errcode = 'GF090';
  end if;
  insert into public.envois_emails (organisation_id, bail_id, nature, reference_id, destinataire, objet, statut, created_by)
  values (v_org, p_bail, p_nature, p_reference, lower(btrim(p_destinataire)), left(p_objet, 200), case when p_reussi then 'envoye' else 'echec' end, (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

-- Les coordonnées de paiement chiffrées, pour qu'une personne qui gère le compte (pas seulement le titulaire) puisse lancer les appels de loyer :
-- l'appel indique où payer. Le déchiffrement se fait côté serveur, avec la clé du serveur ; la valeur ne quitte jamais le serveur.
create function public.coordonnees_paiement_pour_envoi(p_org uuid) returns table (titulaire text, iban_chiffre text, banque text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  return query select c.titulaire, c.iban_chiffre, c.banque from public.coordonnees_paiement c where c.organisation_id = p_org;
end $$;
revoke execute on function public.coordonnees_paiement_pour_envoi(uuid) from public, anon;
grant execute on function public.coordonnees_paiement_pour_envoi(uuid) to authenticated, service_role;
