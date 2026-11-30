-- Retour arrière de la migration 20261127000073 (base des honoraires, période réglée, dépôt de garantie). Jamais joué au démarrage.
-- Rétablit simuler_crg (migration 43) et valider_crg (migration 7), puis retire les colonnes ajoutées : le choix de base et de détenteur
-- est perdu (tous les mandats reviennent au calcul « charges comprises », le seul d'avant). Les montants des CRG émis ne changent pas.
-- À lancer APRÈS le retour de la migration 74.
drop function public.modifier_options_mandat(uuid, text, text);
drop function public.creer_mandat_avec_options(uuid, date, numeric, numeric, text, text);
create or replace function public.simuler_crg(p_mandat uuid, p_debut date, p_fin date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  m public.mandats; v_enc jsonb; v_dep jsonb; v_encaisse bigint; v_dg bigint; v_depenses bigint; v_gli bigint; v_ht integer; v_tva integer; v_net bigint;
begin
  select * into m from public.mandats where id = p_mandat;
  if m.id is null or not private.peut_lire(m.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  perform private.exiger_fonctionnalite(m.organisation_id, 'crg');
  if p_debut is null or p_fin is null or p_fin < p_debut then
    raise exception 'La période du compte rendu n''est pas valable.' using errcode = 'GF041';
  end if;
  if exists (select 1 from public.crg c where c.mandat_id = p_mandat and c.statut = 'valide'
              and daterange(c.periode_debut, c.periode_fin, '[]') && daterange(p_debut, p_fin, '[]')) then
    raise exception 'Un compte rendu validé couvre déjà tout ou partie de cette période.' using errcode = 'GF041';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('date', p.date_paiement, 'lot', l.designation, 'montant_cents', p.montant_cents,
                 'locataire', (select string_agg(trim(lo.prenom || ' ' || lo.nom), ' et ') from public.bail_parties bp join public.locataires lo on lo.id = bp.locataire_id where bp.bail_id = b.id))
                 order by p.date_paiement, p.created_at), '[]'::jsonb),
         coalesce(sum(p.montant_cents), 0)
    into v_enc, v_encaisse
    from public.paiements p join public.baux b on b.id = p.bail_id join public.lots l on l.id = b.lot_id
   where l.mandat_id = p_mandat and p.annule_le is null and p.objet = 'loyer' and p.origine = 'encaissement'
     and p.date_paiement between p_debut and p_fin;
  select coalesce(sum(p.montant_cents), 0) into v_dg
    from public.paiements p join public.baux b on b.id = p.bail_id join public.lots l on l.id = b.lot_id
   where l.mandat_id = p_mandat and p.annule_le is null and p.objet = 'depot_garantie' and p.date_paiement between p_debut and p_fin;
  select coalesce(jsonb_agg(jsonb_build_object('date', d.date_paiement, 'lot', l.designation, 'libelle', d.libelle, 'montant_cents', d.montant_cents)
                 order by d.date_paiement, d.created_at), '[]'::jsonb), coalesce(sum(d.montant_cents), 0)
    into v_dep, v_depenses
    from public.depenses d join public.lots l on l.id = d.lot_id
   where l.mandat_id = p_mandat and d.annulee_le is null and d.date_paiement between p_debut and p_fin;
  -- Cotisations GLI des mois de la période, pour les baux de ce mandat.
  -- Ce que le propriétaire supporte : la cotisation et, le cas échéant, les frais de gestion de l'assurance (avant la migration 43 : la cotisation seule).
  select coalesce(sum(coalesce((x ->> 'facture_cents')::integer, (x ->> 'cotisation_cents')::integer)), 0) into v_gli
    from public.cotisations_gli k, jsonb_array_elements(k.detail -> 'lignes') x
   where k.organisation_id = m.organisation_id and k.statut <> 'annulee' and k.mois between date_trunc('month', p_debut)::date and p_fin
     and x ->> 'mandat_id' = p_mandat::text;
  v_ht := round(v_encaisse * m.taux_honoraires / 100);
  v_tva := round(v_ht * m.taux_tva / 100);
  v_net := v_encaisse - v_ht - v_tva - v_depenses - v_gli;
  return jsonb_build_object('encaisse_cents', v_encaisse, 'depots_garantie_cents', v_dg, 'assiette_cents', v_encaisse,
    'honoraires_ht_cents', v_ht, 'tva_cents', v_tva, 'depenses_cents', v_depenses, 'gli_cents', v_gli, 'net_cents', v_net,
    'reversement_cents', greatest(v_net, 0), 'taux_honoraires', m.taux_honoraires, 'taux_tva', m.taux_tva,
    'encaissements', v_enc, 'depenses', v_dep);
end $$;

create or replace function public.valider_crg(p_mandat uuid, p_debut date, p_fin date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  m public.mandats; s jsonb; v_id uuid; v_numero integer; v_hon uuid; v_rev uuid;
  v_libelle text := 'CRG du ' || to_char(p_debut, 'DD/MM/YYYY') || ' au ' || to_char(p_fin, 'DD/MM/YYYY');
begin
  select * into m from public.mandats where id = p_mandat for update;
  if m.id is null or not private.peut_comptabiliser(m.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  s := public.simuler_crg(p_mandat, p_debut, p_fin);
  perform pg_advisory_xact_lock(hashtextextended(m.organisation_id::text, 45));
  select coalesce(max(numero), 0) + 1 into v_numero from public.crg where organisation_id = m.organisation_id;
  insert into public.crg (organisation_id, mandat_id, numero, periode_debut, periode_fin, encaisse_cents, depots_garantie_cents, assiette_cents,
                          honoraires_ht_cents, tva_cents, depenses_cents, net_cents, reversement_cents, detail, created_by)
  values (m.organisation_id, m.id, v_numero, p_debut, p_fin, (s ->> 'encaisse_cents')::integer, (s ->> 'depots_garantie_cents')::integer,
          (s ->> 'assiette_cents')::integer, (s ->> 'honoraires_ht_cents')::integer, (s ->> 'tva_cents')::integer, (s ->> 'depenses_cents')::integer,
          (s ->> 'net_cents')::integer, (s ->> 'reversement_cents')::integer,
          jsonb_build_object('encaissements', s -> 'encaissements', 'depenses', s -> 'depenses', 'taux_honoraires', m.taux_honoraires, 'taux_tva', m.taux_tva),
          (select auth.uid()))
  returning id into v_id;
  if (s ->> 'honoraires_ht_cents')::integer > 0 then
    v_hon := private.passer_ecriture(m.organisation_id, 'OD', p_fin, 'Honoraires de gestion, ' || v_libelle, jsonb_build_array(
      jsonb_build_object('compte', '404', 'debit', (s ->> 'honoraires_ht_cents')::integer + (s ->> 'tva_cents')::integer, 'tiers_type', 'proprietaire', 'tiers_id', m.id),
      jsonb_build_object('compte', '7061', 'credit', (s ->> 'honoraires_ht_cents')::integer),
      jsonb_build_object('compte', '44571', 'credit', (s ->> 'tva_cents')::integer)), 'crg', v_id);
  end if;
  if (s ->> 'reversement_cents')::integer > 0 then
    v_rev := private.passer_ecriture(m.organisation_id, 'BQ', current_date, 'Reversement au propriétaire, ' || v_libelle, jsonb_build_array(
      jsonb_build_object('compte', '404', 'debit', (s ->> 'reversement_cents')::integer, 'tiers_type', 'proprietaire', 'tiers_id', m.id),
      jsonb_build_object('compte', '5121', 'credit', (s ->> 'reversement_cents')::integer)), 'crg', v_id);
  end if;
  update public.crg set ecriture_honoraires = v_hon, ecriture_reversement = v_rev where id = v_id;
  return v_id;
end $$;

drop function private.imputation_paiements(uuid);
alter table public.crg drop column base_honoraires, drop column depot_garantie_detenteur;
alter table public.mandats drop column base_honoraires, drop column depot_garantie_detenteur;
