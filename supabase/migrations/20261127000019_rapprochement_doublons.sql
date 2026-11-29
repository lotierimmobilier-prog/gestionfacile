-- =============================================================================
-- Rapprochement bancaire : format QIF et alerte de doublon (pratique reprise de Collab).
-- -----------------------------------------------------------------------------
-- Si le loyer a déjà été saisi à la main, rapprocher la même entrée du relevé créerait un
-- second paiement. Un paiement du même montant, sur la même location, à trois jours près
-- et sans lien avec un relevé, déclenche une alerte ; le bailleur confirme (p_forcer) s'il
-- s'agit bien d'un autre paiement. Code : GF100.
-- =============================================================================
alter table public.releves_bancaires drop constraint releves_bancaires_format_check;
alter table public.releves_bancaires add constraint releves_bancaires_format_check check (format in ('csv', 'ofx', 'camt', 'qif'));

create or replace function public.importer_releve(p_org uuid, p_nom text, p_format text, p_lignes jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_releve uuid; v_total integer; v_importees integer;
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if jsonb_typeof(p_lignes) is distinct from 'array' then raise exception 'Le relevé est illisible.' using errcode = 'GF100'; end if;
  v_total := jsonb_array_length(p_lignes);
  if v_total = 0 then raise exception 'Ce relevé ne contient aucune entrée d''argent.' using errcode = 'GF100'; end if;
  if v_total > 5000 then raise exception 'Ce relevé contient plus de 5 000 entrées d''argent : importez une période plus courte.' using errcode = 'GF100'; end if;
  if p_format not in ('csv', 'ofx', 'camt', 'qif') then raise exception 'Format de relevé inconnu.' using errcode = 'GF100'; end if;

  insert into public.releves_bancaires (organisation_id, nom_fichier, format, nb_importees, nb_doublons)
  values (p_org, left(btrim(coalesce(p_nom, 'relevé')), 200), p_format, 0, 0) returning id into v_releve;

  with brut as (
    select (x ->> 'date')::date as d, left(btrim(coalesce(x ->> 'libelle', '')), 400) as l, (x ->> 'montant_cents')::integer as m, n
      from jsonb_array_elements(p_lignes) with ordinality as e(x, n)
  ), rang as (
    select d, l, m, row_number() over (partition by d, m, lower(l) order by n) as k from brut
  ), ins as (
    insert into public.releves_lignes (organisation_id, releve_id, date_operation, libelle, montant_cents, empreinte)
    select p_org, v_releve, d, l, m, md5(d::text || '|' || m || '|' || lower(l) || '|' || k) from rang where m > 0
    on conflict (organisation_id, empreinte) do nothing returning 1
  )
  select count(*) into v_importees from ins;

  update public.releves_bancaires set nb_importees = v_importees, nb_doublons = v_total - v_importees where id = v_releve;
  return jsonb_build_object('releve_id', v_releve, 'importees', v_importees, 'doublons', v_total - v_importees);
end $$;

-- Un paiement saisi à la main qui ressemble à cette entrée de relevé : même location, même montant, trois jours près.
create function private.paiement_semblable(p_bail uuid, p_montant integer, p_date date) returns public.paiements
language sql stable security definer set search_path = '' as $$
  select p.* from public.paiements p
   where p.bail_id = p_bail and p.objet = 'loyer' and p.annule_le is null and p.montant_cents = p_montant
     and p.date_paiement between p_date - 3 and p_date + 3
     and not exists (select 1 from public.releves_lignes l where l.paiement_id = p.id)
   order by abs(p.date_paiement - p_date) limit 1
$$;

drop function public.rapprocher_ligne(uuid, uuid);
create function public.rapprocher_ligne(p_ligne uuid, p_bail uuid, p_forcer boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare l public.releves_lignes; b public.baux; v_paiement uuid; s public.paiements;
begin
  select * into l from public.releves_lignes where id = p_ligne for update;
  if l.id is null or not private.peut_gerer(l.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if l.statut <> 'a_traiter' then raise exception 'Cette entrée est déjà traitée.' using errcode = 'GF100'; end if;
  select * into b from public.baux where id = p_bail;
  if b.id is null or b.organisation_id <> l.organisation_id then raise exception 'Cette location n''existe pas dans votre compte.' using errcode = 'GF100'; end if;
  if not coalesce(p_forcer, false) then
    s := private.paiement_semblable(p_bail, l.montant_cents, l.date_operation);
    if s.id is not null then
      raise exception 'Doublon probable : un paiement de % a déjà été saisi le % pour cette location, sans relevé. S''il s''agit du même virement, ignorez cette entrée du relevé ; sinon, cochez « C''est un autre paiement » et rapprochez-la.',
        replace(to_char(s.montant_cents / 100.0, 'FM9999990.00'), '.', ',') || ' €', to_char(s.date_paiement, 'DD/MM/YYYY') using errcode = 'GF100';
    end if;
  end if;
  v_paiement := public.enregistrer_paiement(p_bail, l.montant_cents, least(l.date_operation, current_date), 'virement', 'locataire',
                                            'Relevé bancaire : ' || left(l.libelle, 120));
  update public.releves_lignes set statut = 'rapproche', bail_id = p_bail, paiement_id = v_paiement, traite_par = (select auth.uid()), traite_le = now() where id = p_ligne;
  return v_paiement;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function public.espace_locataire(text) to anon;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;
revoke execute on function public.relances_auto_a_faire(), public.enregistrer_relance_auto(uuid) from authenticated;
