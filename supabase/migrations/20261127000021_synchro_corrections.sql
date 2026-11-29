-- =============================================================================
-- Synchronisation bancaire : corrections d'après la documentation d'Enable Banking.
-- -----------------------------------------------------------------------------
-- 1. Une opération porte, quand la banque la donne, une référence stable (entry_reference) : c'est elle qui
--    l'identifie d'une lecture à l'autre. Elle remplace l'empreinte date + montant + libellé, qui pouvait
--    confondre ou séparer deux opérations si la banque reformulait un libellé.
-- 2. Un consentement retiré par le client ou expiré passe la connexion en « expirée » (noter_synchro).
-- 3. Renouveler un consentement remplace l'ancien de la même banque, au lieu de les empiler.
-- =============================================================================
create or replace function private.importer_lignes(p_org uuid, p_nom text, p_format text, p_lignes jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_releve uuid; v_total integer; v_importees integer;
begin
  if jsonb_typeof(p_lignes) is distinct from 'array' then raise exception 'Le relevé est illisible.' using errcode = 'GF100'; end if;
  v_total := jsonb_array_length(p_lignes);
  if v_total = 0 then raise exception 'Ce relevé ne contient aucune entrée d''argent.' using errcode = 'GF100'; end if;
  if v_total > 5000 then raise exception 'Ce relevé contient plus de 5 000 entrées d''argent : importez une période plus courte.' using errcode = 'GF100'; end if;
  if p_format not in ('csv', 'ofx', 'camt', 'qif', 'banque') then raise exception 'Format de relevé inconnu.' using errcode = 'GF100'; end if;
  insert into public.releves_bancaires (organisation_id, nom_fichier, format, nb_importees, nb_doublons)
  values (p_org, left(btrim(coalesce(p_nom, 'relevé')), 200), p_format, 0, 0) returning id into v_releve;
  with brut as (
    select (x ->> 'date')::date as d, left(btrim(coalesce(x ->> 'libelle', '')), 400) as l, (x ->> 'montant_cents')::integer as m,
           nullif(left(btrim(coalesce(x ->> 'reference', '')), 200), '') as ref, n
      from jsonb_array_elements(p_lignes) with ordinality as e(x, n)
  ), rang as (
    -- Sans référence de la banque : deux entrées identiques le même jour restent deux lignes, on les numérote.
    select d, l, m, ref, row_number() over (partition by d, m, lower(l) order by n) as k from brut
  ), ins as (
    insert into public.releves_lignes (organisation_id, releve_id, date_operation, libelle, montant_cents, empreinte)
    select p_org, v_releve, d, l, m,
           case when ref is not null then md5('ref|' || ref) else md5(d::text || '|' || m || '|' || lower(l) || '|' || k) end
      from rang where m > 0
    on conflict (organisation_id, empreinte) do nothing returning 1
  )
  select count(*) into v_importees from ins;
  update public.releves_bancaires set nb_importees = v_importees, nb_doublons = v_total - v_importees where id = v_releve;
  return jsonb_build_object('releve_id', v_releve, 'importees', v_importees, 'doublons', v_total - v_importees);
end $$;

drop function public.noter_synchro(uuid, text);
create function public.noter_synchro(p_connexion uuid, p_erreur text, p_expiree boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.connexions_bancaires set derniere_synchro = case when p_erreur is null then now() else derniere_synchro end,
         derniere_erreur = left(p_erreur, 300), statut = case when coalesce(p_expiree, false) and statut = 'active' then 'expiree' else statut end
   where id = p_connexion;
end $$;

create or replace function public.finaliser_connexion_bancaire(p_jeton text, p_comptes jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c public.connexions_bancaires;
begin
  select * into c from public.connexions_bancaires where jeton = p_jeton and statut = 'en_attente' for update;
  if c.id is null or c.demandee_le < now() - interval '30 minutes' then
    raise exception 'Ce lien de retour n''est plus valable. Reprenez la connexion depuis le début.' using errcode = 'GF110';
  end if;
  if not private.peut_gerer(c.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if jsonb_typeof(p_comptes) is distinct from 'array' or jsonb_array_length(p_comptes) = 0 then
    raise exception 'Votre banque n''a donné accès à aucun compte.' using errcode = 'GF110';
  end if;
  -- Renouvellement : le nouveau consentement remplace les anciens de la même banque.
  update public.connexions_bancaires set statut = 'revoquee' where organisation_id = c.organisation_id and banque = c.banque and id <> c.id and statut in ('active', 'expiree');
  update public.connexions_bancaires set statut = 'active', jeton = null, comptes = p_comptes, derniere_erreur = null where id = c.id;
  return c.id;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function public.espace_locataire(text) to anon;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;
revoke execute on function public.relances_auto_a_faire(), public.enregistrer_relance_auto(uuid) from authenticated;
revoke execute on function public.connexions_a_synchroniser(uuid), public.noter_synchro(uuid, text, boolean), public.importer_operations_banque(uuid, jsonb) from authenticated;
