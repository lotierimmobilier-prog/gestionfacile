-- =============================================================================
-- Partage d'un document avec le locataire.
-- -----------------------------------------------------------------------------
-- Le bailleur choisit, document par document, ce que le locataire voit dans son espace (bail, état des lieux, attestation…).
-- Rien n'est partagé par défaut. Seul un document rattaché à une location peut l'être, et le locataire ne voit que les documents
-- de SA location, jamais ceux des autres ni les documents non partagés, même s'il devine un identifiant. Le retrait du partage
-- est immédiat. Chaque changement est tracé. Code : GF130.
-- =============================================================================
alter table public.documents add column visible_locataire boolean not null default false;
create trigger documents_journal_partage after update on public.documents for each row
  when (old.visible_locataire is distinct from new.visible_locataire) execute function private.journaliser();

drop function public.ajouter_document(uuid, text, text, uuid, uuid, text, text);
create function public.ajouter_document(p_org uuid, p_nom text, p_categorie text, p_bail uuid, p_lot uuid, p_base64 text, p_empreinte text, p_partage boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_octets bytea; v_taille integer; v_utilise bigint; v_max bigint; v_id uuid;
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if p_categorie not in ('bail', 'etat_des_lieux', 'assurance', 'diagnostic', 'facture', 'courrier', 'autre') then raise exception 'Choisissez le type de document.' using errcode = 'GF130'; end if;
  if length(btrim(coalesce(p_nom, ''))) not between 1 and 200 then raise exception 'Le nom du document est vide ou trop long.' using errcode = 'GF130'; end if;
  if coalesce(p_empreinte, '') !~ '^[0-9a-f]{64}$' then raise exception 'Empreinte du fichier invalide.' using errcode = 'GF130'; end if;
  if coalesce(p_partage, false) and p_bail is null then raise exception 'Pour partager un document avec le locataire, rattachez-le à sa location.' using errcode = 'GF130'; end if;
  if length(coalesce(p_base64, '')) > 2900000 then raise exception 'Ce document dépasse 2 Mo. Seuls les PDF légers sont acceptés : compressez-le avant de le déposer.' using errcode = 'GF130'; end if;
  begin v_octets := decode(coalesce(p_base64, ''), 'base64'); exception when others then raise exception 'Ce fichier est illisible.' using errcode = 'GF130'; end;
  v_taille := coalesce(length(v_octets), 0);
  if v_taille = 0 then raise exception 'Ce fichier est vide.' using errcode = 'GF130'; end if;
  if v_taille > 2097152 then raise exception 'Ce document dépasse 2 Mo. Seuls les PDF légers sont acceptés : compressez-le avant de le déposer.' using errcode = 'GF130'; end if;
  if substring(v_octets from 1 for 5) <> '\x255044462d'::bytea then raise exception 'Seuls les fichiers PDF sont acceptés.' using errcode = 'GF130'; end if;
  if p_bail is not null and not exists (select 1 from public.baux where id = p_bail and organisation_id = p_org) then raise exception 'Cette location n''existe pas dans votre compte.' using errcode = 'GF130'; end if;
  if p_lot is not null and not exists (select 1 from public.lots where id = p_lot and organisation_id = p_org) then raise exception 'Ce logement n''existe pas dans votre compte.' using errcode = 'GF130'; end if;
  perform 1 from public.organisations where id = p_org for update;
  select coalesce(sum(taille_octets), 0) into v_utilise from public.documents where organisation_id = p_org;
  v_max := private.stockage_max(p_org);
  if v_utilise + v_taille > v_max then
    raise exception 'Votre espace de documents est plein (% Mo utilisés sur % Mo). Supprimez un document ou passez à l''offre supérieure.',
      round(v_utilise / 1048576.0, 1), round(v_max / 1048576.0, 1) using errcode = 'GF130';
  end if;
  insert into public.documents (organisation_id, bail_id, lot_id, categorie, nom, taille_octets, empreinte, visible_locataire)
  values (p_org, p_bail, p_lot, p_categorie, btrim(p_nom), v_taille, p_empreinte, coalesce(p_partage, false)) returning id into v_id;
  insert into public.documents_contenus (document_id, contenu) values (v_id, v_octets);
  return v_id;
end $$;

create function public.partager_document(p_id uuid, p_visible boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.documents;
begin
  select * into d from public.documents where id = p_id for update;
  if d.id is null or not private.peut_gerer(d.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if coalesce(p_visible, false) and d.bail_id is null then raise exception 'Pour partager un document avec le locataire, rattachez-le à sa location.' using errcode = 'GF130'; end if;
  update public.documents set visible_locataire = coalesce(p_visible, false) where id = p_id;
end $$;

-- Le locataire télécharge un document partagé, avec son lien personnel : jamais un autre, même en devinant son identifiant.
create function public.lire_document_locataire(p_jeton text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_bail uuid; d public.documents;
begin
  if length(coalesce(p_jeton, '')) < 48 then return null; end if;
  select bail_id into v_bail from public.acces_locataires where jeton_empreinte = private.empreinte(p_jeton) and revoque_le is null;
  if v_bail is null then return null; end if;
  select * into d from public.documents where id = p_id and bail_id = v_bail and visible_locataire;
  if d.id is null then return null; end if;
  return jsonb_build_object('nom', d.nom, 'base64', (select encode(contenu, 'base64') from public.documents_contenus where document_id = d.id));
end $$;

create or replace function public.espace_locataire(p_jeton text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_bail uuid; b public.baux;
begin
  if length(coalesce(p_jeton, '')) < 48 then return null; end if;
  select bail_id into v_bail from public.acces_locataires where jeton_empreinte = private.empreinte(p_jeton) and revoque_le is null;
  if v_bail is null then return null; end if;
  select * into b from public.baux where id = v_bail;
  return jsonb_build_object(
    'bail_id', b.id, 'organisation_id', b.organisation_id,
    'bailleur', (select jsonb_build_object('nom', coalesce(m.raison_sociale, o.nom), 'adresse', coalesce(m.adresse, o.adresse),
                   'code_postal', coalesce(m.code_postal, o.code_postal), 'ville', coalesce(m.ville, o.ville), 'couleur', m.couleur)
                   from public.organisations o left join public.organisation_marque m on m.organisation_id = o.id where o.id = b.organisation_id),
    'paiement', (select jsonb_build_object('titulaire', c.titulaire, 'iban_chiffre', c.iban_chiffre) from public.coordonnees_paiement c where c.organisation_id = b.organisation_id),
    'documents', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'nom', d.nom, 'categorie', d.categorie, 'taille_octets', d.taille_octets) order by d.created_at desc), '[]'::jsonb)
                    from public.documents d where d.bail_id = b.id and d.visible_locataire),
    'locataire', (select string_agg(trim(lo.prenom || ' ' || lo.nom), ' et ') from public.bail_parties bp join public.locataires lo on lo.id = bp.locataire_id where bp.bail_id = b.id),
    'logement', (select jsonb_build_object('designation', l.designation, 'adresse', l.adresse, 'code_postal', l.code_postal, 'ville', l.ville) from public.lots l where l.id = b.lot_id),
    'loyer_cents', b.loyer_cents, 'charges_cents', b.charges_cents, 'mode_charges', b.mode_charges, 'date_debut', b.date_debut, 'date_fin', b.date_fin,
    'solde_cents', (select greatest(coalesce(sum(e.reste_cents), 0), 0) from public.echeances_etat e where e.bail_id = b.id and e.date_echeance <= current_date and e.reste_cents > 100),
    'echeances', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'periode_debut', e.periode_debut, 'periode_fin', e.periode_fin, 'date_echeance', e.date_echeance,
                    'loyer_cents', e.loyer_cents, 'charges_cents', e.charges_cents, 'total_cents', e.total_cents, 'paye_cents', e.paye_cents,
                    'reste_cents', e.reste_cents, 'statut', e.statut, 'en_retard', e.en_retard, 'nature', e.nature) order by e.periode_debut desc), '[]'::jsonb)
                    from public.echeances_etat e where e.bail_id = b.id));
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function public.espace_locataire(text), public.lire_document_locataire(text, uuid) to anon;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;
revoke execute on function public.relances_auto_a_faire(), public.enregistrer_relance_auto(uuid) from authenticated;
revoke execute on function public.connexions_a_synchroniser(uuid), public.noter_synchro(uuid, text, boolean), public.importer_operations_banque(uuid, jsonb) from authenticated;
revoke execute on function public.envois_auto_a_faire() from authenticated;
