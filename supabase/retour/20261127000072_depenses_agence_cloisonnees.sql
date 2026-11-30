-- =============================================================================
-- RETOUR ARRIÈRE de la migration 20261127000072_depenses_agence_cloisonnees.sql. Jamais joué au démarrage ni par run.sh : à lancer à la main.
-- -----------------------------------------------------------------------------
-- Remet les fonctions dans l'état des migrations 7 (enregistrer_depense), 43 (simuler_crg) et 64 (répartition « Tous »), puis retire ce que la 72 a
-- ajouté. ATTENTION : les colonnes mandat_id, immeuble_id et frais_agence de `depenses` et la table depenses_reaffectations disparaissent avec leurs
-- données. Avant de revenir en arrière, réaffecter ou annuler à la main les dépenses rattachées à un mandat, à un immeuble ou aux frais de l'agence :
-- une fois les colonnes retirées, elles redeviennent des dépenses sans logement (les écritures comptables, elles, ne sont pas touchées).
-- Testé en CI : supabase/tests/99_depenses_agence.sql (migration, retour, migration).
-- =============================================================================

drop function public.rapport_agence(uuid, integer);
drop function public.bilan_annuel_agence(uuid, integer, uuid);
drop function public.reaffecter_depense(uuid, text, uuid);
drop function public.annuler_reaffectation_depense(uuid);
drop function public.depenses_a_reaffecter(uuid);
drop function public.enregistrer_depense_rattachee(uuid, text, uuid, date, text, text, integer, public.depense_categorie);

create or replace function public.enregistrer_depense(p_org uuid, p_lot uuid, p_date date, p_libelle text, p_fournisseur text,
                                                      p_montant_cents integer, p_categorie public.depense_categorie) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid; v_compte text; v_mandat uuid;
begin
  if not private.peut_gerer(p_org) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if coalesce(p_montant_cents, 0) <= 0 then
    raise exception 'Le montant de la dépense doit être supérieur à zéro.' using errcode = 'GF031';
  end if;
  if p_lot is not null and not exists (select 1 from public.lots where id = p_lot and organisation_id = p_org) then
    raise exception 'Ce logement n''appartient pas à ce compte.' using errcode = 'GF031';
  end if;
  if p_date > current_date then
    raise exception 'Une dépense ne peut pas être datée dans le futur.' using errcode = 'GF031';
  end if;
  select mandat_id into v_mandat from public.lots where id = p_lot;
  v_compte := case p_categorie
    when 'gestion' then '622' when 'autre_deductible' then '622' when 'assurance' then '616' when 'travaux' then '615'
    when 'taxe_fonciere' then '635' when 'interets_emprunt' then '661' when 'non_deductible' then '671' else '614' end;
  insert into public.comptes (organisation_id, numero, libelle, nature, est_systeme)
  values (p_org, '671', 'Charges non déductibles', 'charge', true) on conflict (organisation_id, numero) do nothing;
  insert into public.depenses (organisation_id, lot_id, date_paiement, libelle, fournisseur, montant_cents, categorie, created_by)
  values (p_org, p_lot, p_date, trim(p_libelle), nullif(trim(p_fournisseur), ''), p_montant_cents, p_categorie, (select auth.uid()))
  returning id into v_id;
  -- Logement sous mandat : la dépense est payée sur les fonds du propriétaire.
  update public.depenses set ecriture_id = private.passer_ecriture(p_org, 'AC', p_date, trim(p_libelle),
    case when v_mandat is not null then jsonb_build_array(
           jsonb_build_object('compte', '404', 'debit', p_montant_cents, 'tiers_type', 'proprietaire', 'tiers_id', v_mandat),
           jsonb_build_object('compte', '5121', 'credit', p_montant_cents))
         else jsonb_build_array(jsonb_build_object('compte', v_compte, 'debit', p_montant_cents),
                                jsonb_build_object('compte', '512', 'credit', p_montant_cents)) end,
    'depense', v_id) where id = v_id;
  return v_id;
end $$;

drop function private.depenses_tous_reparties(uuid, date, date);
create function private.depenses_tous_reparties(p_org uuid, p_debut date, p_fin date)
returns table (depense_id uuid, lot_id uuid, date_paiement date, categorie text, montant_cents bigint)
language sql stable security definer set search_path = '' as $$
  with d as (
    select x.id, x.date_paiement, x.categorie::text as categorie, x.montant_cents
      from public.depenses x
     where x.organisation_id = p_org and x.lot_id is null and x.annulee_le is null and x.date_paiement between p_debut and p_fin
  ), cand as (
    select d.id as dep, l.id as lot, l.designation, l.prix_achat_cents, l.surface_m2
      from d join public.lots l
        on l.organisation_id = p_org and not l.est_demo and l.statut in ('vacant', 'loue')
       and (l.date_achat is null or l.date_achat <= d.date_paiement)
  ), cles as (
    select dep, case when bool_and(prix_achat_cents is not null) then 'prix' when bool_and(surface_m2 is not null) then 'surface' else 'egal' end as cle
      from cand group by dep
  ), poids as (
    select c.dep, c.lot,
           case m.cle when 'prix' then c.prix_achat_cents::numeric when 'surface' then c.surface_m2 * 100 else 1::numeric end as w,
           row_number() over (partition by c.dep order by c.designation, c.lot) as rang
      from cand c join cles m on m.dep = c.dep
  ), part as (
    select p.dep, p.lot, p.rang,
           floor(d.montant_cents * p.w / sum(p.w) over (partition by p.dep))::bigint as m
      from poids p join d on d.id = p.dep
  )
  select d.id, p.lot, d.date_paiement, d.categorie,
         p.m + case when p.rang = 1 then d.montant_cents - sum(p.m) over (partition by p.dep) else 0 end
    from part p join d on d.id = p.dep
   order by d.date_paiement, d.id, p.rang
$$;
create or replace function public.depenses_reparties(p_org uuid, p_debut date, p_fin date)
returns table (lot_id uuid, date_paiement date, categorie text, montant_cents bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.peut_lire(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  return query
    select x.lot_id, x.date_paiement, x.categorie::text, x.montant_cents::bigint
      from public.depenses x
     where x.organisation_id = p_org and x.annulee_le is null and x.date_paiement between p_debut and p_fin
       and (x.lot_id is not null or not exists (select 1 from private.depenses_tous_reparties(p_org, p_debut, p_fin) r where r.depense_id = x.id))
    union all
    select r.lot_id, r.date_paiement, r.categorie, r.montant_cents from private.depenses_tous_reparties(p_org, p_debut, p_fin) r;
end $$;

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

drop function private.depenses_du_mandat(uuid, date, date);
drop function private.depenses_a_reaffecter(uuid, date, date);
drop function private.ecrire_depense(uuid, uuid, uuid, public.depense_categorie, integer, date, text);
drop function private.cible_depense(uuid, text, uuid);
drop function private.mandat_de_la_depense(public.depenses);
drop function private.mandat_de_l_immeuble(uuid);
drop function private.immeuble_mixte(uuid);
drop function private.mandats_de_l_immeuble(uuid);
drop function private.est_agence(uuid);

drop table public.depenses_reaffectations;
alter table public.depenses drop constraint depenses_une_seule_cible;
drop index public.depenses_mandat_idx;
drop index public.depenses_immeuble_idx;
alter table public.depenses drop column mandat_id, drop column immeuble_id, drop column frais_agence;

-- Les droits des fonctions restaurées sont ceux d'avant (create or replace les conserve) ; la répartition privée n'est pas appelable par les utilisateurs.
revoke execute on function private.depenses_tous_reparties(uuid, date, date), private.additionner_depenses(jsonb, jsonb) from public, anon, authenticated;
