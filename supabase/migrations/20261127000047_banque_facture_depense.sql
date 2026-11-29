-- =============================================================================
-- Nom de la banque sur les coordonnées de paiement, et facture jointe à une dépense.
-- -----------------------------------------------------------------------------
-- * Le nom de la banque accompagne l'IBAN sur l'avis d'échéance, l'appel de loyer et l'espace du locataire.
-- * Une dépense peut porter sa facture : un document du compte (catégorie « facture »), rattaché par `rattacher_facture_depense`. Code : GF280.
-- =============================================================================

alter table public.coordonnees_paiement add column banque text check (banque is null or length(banque) <= 120);
create or replace view public.coordonnees_paiement_visibles with (security_invoker = false) as
  select organisation_id, titulaire, iban_fin, banque from public.coordonnees_paiement where private.peut_lire(organisation_id);

create function public.regler_banque_paiement(p_org uuid, p_banque text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  update public.coordonnees_paiement set banque = nullif(btrim(p_banque), '') where organisation_id = p_org;
end $$;

alter table public.depenses add column document_id uuid references public.documents (id) on delete set null;
create function public.rattacher_facture_depense(p_depense uuid, p_document uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.depenses;
begin
  select * into d from public.depenses where id = p_depense;
  if d.id is null or not private.peut_gerer(d.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if not exists (select 1 from public.documents where id = p_document and organisation_id = d.organisation_id and categorie = 'facture') then
    raise exception 'Cette facture n''existe pas dans votre compte.' using errcode = 'GF280';
  end if;
  update public.depenses set document_id = p_document where id = p_depense;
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
    'paiement', (select jsonb_build_object('titulaire', c.titulaire, 'iban_chiffre', c.iban_chiffre, 'banque', c.banque) from public.coordonnees_paiement c where c.organisation_id = b.organisation_id),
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

revoke execute on function public.regler_banque_paiement(uuid, text), public.rattacher_facture_depense(uuid, uuid) from public, anon;
grant execute on function public.regler_banque_paiement(uuid, text), public.rattacher_facture_depense(uuid, uuid) to authenticated, service_role;
grant execute on function public.espace_locataire(text) to anon;
