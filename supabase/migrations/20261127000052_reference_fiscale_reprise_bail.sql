-- =============================================================================
-- Référence fiscale du logement + reprise complète d'un bail signé avec Signabail.
-- -----------------------------------------------------------------------------
-- 1. lots.reference_fiscale : le numéro fiscal du local (invariant), saisi sur la fiche du logement. Majuscules et chiffres,
--    sans espace ; Quittancio n'en vérifie que la forme (6 à 20 caractères), jamais la valeur.
-- 2. Version 2 du message Signabail : un bloc facultatif « reprise » (logement, locataires, conditions du bail). Quand il est
--    présent, Quittancio crée le logement s'il n'existe pas, complète les champs VIDES du logement existant (jamais d'écrasement),
--    crée les locataires et la location avec ses échéances, puis rattache le PDF à cette location.
--    Garde-fous : une location déjà en cours n'est jamais remplacée ; un début de bail trop ancien (plus de 62 jours) ou des
--    montants illisibles ne créent rien. Dans tous les cas le PDF reste rangé et le journal dit ce qui a été repris.
-- Code : GF140. Fonctions réservées à la clé de service.
-- =============================================================================
alter table public.lots add column reference_fiscale text check (reference_fiscale is null or reference_fiscale ~ '^[A-Z0-9]{6,20}$');
alter table public.liaison_documents
  add column reprise text check (reprise in ('complete', 'partielle', 'aucune')),
  add column reprise_motif text check (length(reprise_motif) <= 400);

create function public.reprendre_bail_signe(p_document uuid, p_reprise jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d public.documents; v_org uuid; v_lot uuid; v_bail uuid; v_n integer; v_cree_lot boolean := false;
  lg jsonb := coalesce(p_reprise -> 'logement', '{}'::jsonb); bl jsonb := coalesce(p_reprise -> 'bail', '{}'::jsonb);
  v_locs jsonb := coalesce(p_reprise -> 'locataires', '[]'::jsonb); loc jsonb; v_premier jsonb; v_id uuid; v_ids uuid[] := '{}';
  v_motif text; v_type public.bail_type; v_loyer integer; v_debut date; v_fin date; v_ref text; v_surface numeric; v_pieces integer;
  v_adresse text; v_cp text;
begin
  select * into d from public.documents where id = p_document;
  if d.id is null or not exists (select 1 from public.liaison_documents where document_id = p_document and source = 'signabail' and type = 'bail.signe') then
    raise exception 'Document de liaison introuvable.' using errcode = 'GF140';
  end if;
  v_org := d.organisation_id; v_lot := d.lot_id;
  v_adresse := nullif(btrim(left(lg ->> 'adresse', 200)), ''); v_cp := nullif(btrim(left(lg ->> 'code_postal', 10)), '');
  v_ref := nullif(upper(regexp_replace(coalesce(lg ->> 'reference_fiscale', ''), '[\s.-]', '', 'g')), '');
  if v_ref is not null and v_ref !~ '^[A-Z0-9]{6,20}$' then v_ref := null; end if;
  begin v_surface := nullif(lg ->> 'surface_m2', '')::numeric; exception when others then v_surface := null; end;
  if v_surface is not null and not (v_surface > 0 and v_surface < 100000) then v_surface := null; end if;
  begin v_pieces := nullif(lg ->> 'nb_pieces', '')::integer; exception when others then v_pieces := null; end;
  if v_pieces is not null and v_pieces <= 0 then v_pieces := null; end if;

  -- Le logement : rattaché par l'adresse à la réception ; sinon créé (sauf adresse ambiguë ou limite de l'offre atteinte).
  if v_lot is null and v_adresse is not null then
    select count(*) into v_n from public.lots l where l.organisation_id = v_org and not l.est_demo and private.norm_texte(l.adresse) = private.norm_texte(v_adresse)
       and (v_cp is null or l.code_postal = v_cp);
    if v_n > 0 then v_motif := 'Plusieurs logements portent cette adresse : rien n''a été créé.';
    else
      begin
        insert into public.lots (organisation_id, designation, adresse, code_postal, ville, type, meuble, surface_m2, nb_pieces, reference_fiscale, dpe_classe)
        values (v_org, left(coalesce(nullif(btrim(lg ->> 'designation'), ''), v_adresse), 120), v_adresse, v_cp, nullif(btrim(left(lg ->> 'ville', 100)), ''),
                coalesce(case when (lg ->> 'type') in ('appartement', 'maison', 'chambre', 'garage', 'parking', 'local_commercial', 'bureau', 'autre') then (lg ->> 'type') end, 'appartement')::public.lot_type,
                coalesce((bl ->> 'type') = 'meuble', false), v_surface, v_pieces, v_ref,
                case when (lg ->> 'dpe_classe') in ('A', 'B', 'C', 'D', 'E', 'F', 'G') then lg ->> 'dpe_classe' end)
        returning id into v_lot;
        v_cree_lot := true;
      exception when others then v_motif := 'Le logement n''a pas pu être créé : ' || left(sqlerrm, 200);
      end;
    end if;
  elsif v_lot is not null then
    -- Complète seulement ce qui est vide.
    update public.lots set surface_m2 = coalesce(surface_m2, v_surface), nb_pieces = coalesce(nb_pieces, v_pieces), reference_fiscale = coalesce(reference_fiscale, v_ref),
           dpe_classe = coalesce(dpe_classe, case when (lg ->> 'dpe_classe') in ('A', 'B', 'C', 'D', 'E', 'F', 'G') then lg ->> 'dpe_classe' end)
     where id = v_lot;
  end if;

  -- La location.
  if v_lot is not null and v_motif is null then
    if exists (select 1 from public.baux where lot_id = v_lot and statut = 'actif') then
      v_motif := 'Une location est déjà en cours sur ce logement : elle n''a pas été remplacée.';
    elsif jsonb_typeof(v_locs) <> 'array' or jsonb_array_length(v_locs) = 0 then
      v_motif := 'Le message ne donne aucun locataire.';
    else
      begin
        v_loyer := (bl ->> 'loyer_cents')::integer; v_debut := (bl ->> 'date_debut')::date;
        v_type := coalesce(case when (bl ->> 'type') in ('vide', 'meuble', 'mobilite', 'etudiant', 'garage', 'commercial', 'professionnel') then (bl ->> 'type') end, 'vide')::public.bail_type;
        if v_loyer is null or v_loyer <= 0 or v_loyer > 10000000 or v_debut is null then raise exception 'conditions illisibles'; end if;
        if v_debut < current_date - 62 then
          v_motif := 'Le bail a débuté il y a plus de deux mois : saisissez-le à la main pour choisir à partir de quand compter les loyers.';
        end if;
      exception when others then
        v_motif := coalesce(v_motif, 'Les conditions du bail (loyer, date de début) sont illisibles : saisissez la location à la main.');
      end;
      if v_motif is null then
        begin
          perform private.agir_comme_proprietaire(v_org);
          -- Chaque locataire : repris s'il existe déjà (mêmes nom et prénom), sinon créé.
          for loc in select * from jsonb_array_elements(v_locs) limit 10 loop
            if nullif(btrim(loc ->> 'nom'), '') is null then continue; end if;
            select id into v_id from public.locataires where organisation_id = v_org and not est_demo
               and private.norm_texte(nom) = private.norm_texte(loc ->> 'nom') and private.norm_texte(prenom) = private.norm_texte(loc ->> 'prenom') limit 1;
            if v_id is null then
              insert into public.locataires (organisation_id, civilite, prenom, nom, email, telephone)
              values (v_org, nullif(left(btrim(loc ->> 'civilite'), 20), ''), left(btrim(coalesce(loc ->> 'prenom', '')), 120), left(btrim(loc ->> 'nom'), 120),
                      nullif(left(btrim(loc ->> 'email'), 254), ''), nullif(left(btrim(loc ->> 'telephone'), 30), ''))
              returning id into v_id;
            end if;
            v_ids := v_ids || v_id; v_id := null;
          end loop;
          if coalesce(array_length(v_ids, 1), 0) = 0 then raise exception 'aucun locataire lisible'; end if;
          v_bail := public.creer_location(v_org, v_lot, jsonb_build_object('id', v_ids[1]), jsonb_build_object(
            'type', v_type, 'date_debut', v_debut, 'loyer_cents', v_loyer,
            'charges_cents', greatest(coalesce(nullif(bl ->> 'charges_cents', '')::integer, 0), 0),
            'mode_charges', case when (bl ->> 'mode_charges') in ('provision', 'forfait') then bl ->> 'mode_charges' else 'provision' end,
            'jour_echeance', case when (nullif(bl ->> 'jour_echeance', '')::integer) between 1 and 28 then (bl ->> 'jour_echeance')::integer else 1 end,
            'terme', case when (bl ->> 'terme') in ('a_echoir', 'echu') then bl ->> 'terme' else 'a_echoir' end,
            'depot_garantie_cents', greatest(coalesce(nullif(bl ->> 'depot_garantie_cents', '')::integer, 0), 0)));
          for v_n in 2 .. coalesce(array_length(v_ids, 1), 0) loop
            insert into public.bail_parties (bail_id, locataire_id, organisation_id) values (v_bail, v_ids[v_n], v_org) on conflict do nothing;
          end loop;
          -- Un bail à durée fixe (mobilité, étudiant) : sa fin est reprise ; un bail ordinaire se renouvelle tacitement.
          begin v_fin := nullif(bl ->> 'date_fin', '')::date; exception when others then v_fin := null; end;
          if v_fin is not null and v_fin > v_debut and v_fin > current_date and v_type in ('mobilite', 'etudiant') then
            perform public.terminer_bail(v_bail, v_fin);
          end if;
          update public.documents set bail_id = v_bail, lot_id = v_lot where id = p_document;
        exception when others then
          v_bail := null; v_motif := 'La location n''a pas pu être créée : ' || left(sqlerrm, 200);
        end;
      end if;
    end if;
  end if;
  if v_lot is not null and d.lot_id is null then update public.documents set lot_id = v_lot where id = p_document and lot_id is null; end if;

  update public.liaison_documents set reprise = case when v_bail is not null then 'complete' when v_cree_lot or v_lot is not null then 'partielle' else 'aucune' end,
         reprise_motif = left(v_motif, 400),
         rattache_a = case when v_bail is not null then 'location' when v_lot is not null then 'logement' else rattache_a end
   where document_id = p_document;
  return jsonb_build_object('reprise', case when v_bail is not null then 'complete' when v_lot is not null then 'partielle' else 'aucune' end,
                            'logement_cree', v_cree_lot, 'bail_cree', v_bail is not null, 'motif', v_motif);
end $$;
revoke execute on function public.reprendre_bail_signe(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.reprendre_bail_signe(uuid, jsonb) to service_role;
