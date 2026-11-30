-- =============================================================================
-- Compte rendu de gestion (lot D) : base des honoraires, période réglée par chaque encaissement, dépôt de garantie.
-- -----------------------------------------------------------------------------
-- Migration ADDITIVE : rien ne change pour l'existant.
--   * mandats.base_honoraires : « charges_comprises » (défaut : le calcul actuel, sur tout ce qui est encaissé) ou « hors_charges »
--     (seule la part de LOYER de chaque encaissement entre dans la base). Les mandats existants gardent « charges_comprises » :
--     aucun montant ne bouge. Un CRG émis garde la base avec laquelle il a été calculé (colonne crg.base_honoraires) et ne se recalcule jamais.
--   * mandats.depot_garantie_detenteur : qui conserve les dépôts de garantie (« agence » ou « proprietaire »). Vide = non précisé (existant).
--     Mention d'information du CRG : aucune écriture ne change, le dépôt reste hors de la base des honoraires et hors des encaissements de loyer.
--   * private.imputation_paiements : imputation des paiements aux échéances, plus ancien dû d'abord. Même logique que la vue echeances_etat
--     (les paiements s'empilent dans l'ordre des dates et couvrent les échéances dans l'ordre de leur période) : la somme imputée à une
--     échéance est exactement ce que la vue appelle « payé ». Un paiement qui dépasse tous les loyers appelés est une avance.
--   * simuler_crg / valider_crg : détail enrichi (période réglée, part de loyer et de charges, dépôts de garantie).
-- Fiches juridiques : aucun texte de loi n'est appliqué ici. La base des honoraires est une clause du mandat ; la répartition d'un paiement
-- partiel entre loyer et charges se fait au prorata (pratique de gestion, à valider par l'agence). Codes : GF360 à GF362.
-- =============================================================================

alter table public.mandats
  add column base_honoraires text not null default 'charges_comprises' check (base_honoraires in ('charges_comprises', 'hors_charges')),
  add column depot_garantie_detenteur text check (depot_garantie_detenteur in ('agence', 'proprietaire'));

alter table public.crg
  add column base_honoraires text not null default 'charges_comprises' check (base_honoraires in ('charges_comprises', 'hors_charges')),
  add column depot_garantie_detenteur text check (depot_garantie_detenteur in ('agence', 'proprietaire'));

-- Imputation des paiements de loyer aux échéances d'un bail ----------------------------------------------------------
-- Les paiements (non annulés, objet « loyer », tous confondus comme dans echeances_etat) sont rangés par date puis par ordre de saisie et
-- mis bout à bout ; les échéances (toutes natures) sont mises bout à bout par période. Chaque paiement couvre la part des échéances
-- qui recouvre son segment. Ce qui dépasse la dernière échéance est une avance (echeance_id nul).
-- La part de loyer d'un recouvrement se calcule au prorata de la composition de l'échéance, par cumul arrondi : la somme des parts d'une
-- échéance réglée en plusieurs fois retombe exactement sur son loyer.
create function private.imputation_paiements(p_bail uuid)
returns table (paiement_id uuid, echeance_id uuid, nature text, periode_debut date, periode_fin date,
               montant_cents integer, loyer_cents integer, charges_cents integer, solde boolean)
language sql stable security definer set search_path = '' as $$
  select x.paiement_id, x.echeance_id, x.nature, x.periode_debut, x.periode_fin, x.montant_cents, x.loyer_cents,
         case when x.echeance_id is null then x.montant_cents - x.loyer_cents else x.charges_cents end, x.solde
    from (
      with p as (
        select id, montant_cents, sum(montant_cents) over (order by date_paiement, created_at, id) as fin
          from public.paiements where bail_id = p_bail and annule_le is null and objet = 'loyer'
      ), credit as (
        -- Avance de reprise (reprise d'historique avec trop-perçu) : elle couvre les premières échéances, comme dans echeances_etat,
        -- mais ce n'est pas un paiement : elle ne figure dans aucun encaissement.
        select coalesce(sum(-solde_cents), 0)::bigint as total from public.reprises_historique
         where bail_id = p_bail and annulee_le is null and solde_cents < 0
      ), pp as (select p.id, p.fin - p.montant_cents + credit.total as deb, p.fin + credit.total as fin from p cross join credit),
      e as (
        select id, nature, periode_debut, periode_fin, loyer_cents, total_cents,
               sum(total_cents) over (order by periode_debut, nature) as fin
          from public.echeances where bail_id = p_bail
      ), ee as (select *, fin - total_cents as deb from e),
      r as (
        select pp.id as paiement_id, ee.id as echeance_id, ee.nature, ee.periode_debut, ee.periode_fin,
               greatest(pp.deb, ee.deb) as a, least(pp.fin, ee.fin) as z, ee.deb as edeb, ee.loyer_cents as el, ee.total_cents as et,
               (pp.fin >= ee.fin) as solde
          from pp join ee on least(pp.fin, ee.fin) > greatest(pp.deb, ee.deb)
      ), couvert as (select coalesce(max(fin), 0) as fin from e),
      b as (select loyer_cents, charges_cents from public.baux where id = p_bail)
      select r.paiement_id, r.echeance_id, r.nature, r.periode_debut, r.periode_fin,
             (r.z - r.a)::integer as montant_cents,
             (round((r.z - r.edeb)::numeric * r.el / r.et) - round((r.a - r.edeb)::numeric * r.el / r.et))::integer as loyer_cents,
             ((r.z - r.a) - (round((r.z - r.edeb)::numeric * r.el / r.et) - round((r.a - r.edeb)::numeric * r.el / r.et)))::integer as charges_cents,
             r.solde
        from r
      union all
      select pp.id, null::uuid, null::text, null::date, null::date,
             (pp.fin - greatest(pp.deb, couvert.fin))::integer,
             case when b.loyer_cents + b.charges_cents > 0
                  then round((pp.fin - greatest(pp.deb, couvert.fin))::numeric * b.loyer_cents / (b.loyer_cents + b.charges_cents))::integer
                  else (pp.fin - greatest(pp.deb, couvert.fin))::integer end,
             0, false
        from pp cross join couvert cross join b where pp.fin > couvert.fin
    ) x
$$;

-- Mandat : création avec choix explicite de la base des honoraires et du détenteur des dépôts -------------------------
-- (creer_mandat reste tel quel : base « charges comprises », détenteur non précisé.)
create function public.creer_mandat_avec_options(p_proprietaire uuid, p_date_debut date, p_taux numeric, p_tva numeric,
                                                 p_base text, p_detenteur text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_id uuid; v_numero integer; v_base text := coalesce(nullif(btrim(p_base), ''), 'charges_comprises');
begin
  select organisation_id into v_org from public.proprietaires where id = p_proprietaire;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  perform private.exiger_fonctionnalite(v_org, 'mandats');
  if p_taux is null or p_taux < 0 or p_taux > 30 then
    raise exception 'Le taux d''honoraires se situe entre 0 et 30 %%.' using errcode = 'GF040';
  end if;
  if v_base not in ('charges_comprises', 'hors_charges') then
    raise exception 'La base des honoraires est le loyer hors charges ou le loyer charges comprises.' using errcode = 'GF360';
  end if;
  if nullif(btrim(p_detenteur), '') is not null and btrim(p_detenteur) not in ('agence', 'proprietaire') then
    raise exception 'Le dépôt de garantie est conservé par l''agence ou par le propriétaire.' using errcode = 'GF361';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_org::text, 44));
  select coalesce(max(numero), 0) + 1 into v_numero from public.mandats where organisation_id = v_org;
  insert into public.mandats (organisation_id, proprietaire_id, numero, date_debut, taux_honoraires, taux_tva, base_honoraires, depot_garantie_detenteur)
  values (v_org, p_proprietaire, v_numero, p_date_debut, p_taux, coalesce(p_tva, 20), v_base, nullif(btrim(p_detenteur), '')) returning id into v_id;
  return v_id;
end $$;

-- Modification de la base des honoraires et du détenteur du dépôt de garantie d'un mandat existant.
-- Elle vaut pour les comptes rendus ÉTABLIS ENSUITE : un CRG déjà émis garde sa base et son montant (colonnes figées à la validation).
-- Le journal du compte trace l'ancienne et la nouvelle valeur (trigger mandats_journal). Le taux et les dates du mandat ne changent pas ici.
-- p_base ou p_detenteur nul : la valeur actuelle est conservée ; p_detenteur vide : « non précisé ».
create function public.modifier_options_mandat(p_mandat uuid, p_base text, p_detenteur text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.mandats; v_base text := nullif(btrim(p_base), '');
begin
  select * into m from public.mandats where id = p_mandat for update;
  if m.id is null or not private.peut_gerer(m.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  perform private.exiger_fonctionnalite(m.organisation_id, 'mandats');
  if v_base is not null and v_base not in ('charges_comprises', 'hors_charges') then
    raise exception 'La base des honoraires est le loyer hors charges ou le loyer charges comprises.' using errcode = 'GF360';
  end if;
  if nullif(btrim(p_detenteur), '') is not null and btrim(p_detenteur) not in ('agence', 'proprietaire') then
    raise exception 'Le dépôt de garantie est conservé par l''agence ou par le propriétaire.' using errcode = 'GF361';
  end if;
  update public.mandats set base_honoraires = coalesce(v_base, base_honoraires),
         depot_garantie_detenteur = case when p_detenteur is null then depot_garantie_detenteur else nullif(btrim(p_detenteur), '') end
   where id = p_mandat;
end $$;

-- Compte rendu : simulation ---------------------------------------------------------------------------------------------
-- Même calcul qu'avant (migration 43), avec en plus :
--   * pour chaque encaissement : sa part de loyer et de charges, et la ou les périodes qu'il règle (« imputations »), plus l'éventuelle avance ;
--   * la base des honoraires du mandat : « charges comprises » = tout l'encaissé (comportement d'avant), « hors charges » = les parts de loyer ;
--   * les dépôts de garantie reçus dans la période, en liste, avec le détenteur ; ils n'entrent ni dans l'encaissé ni dans l'assiette.
create or replace function public.simuler_crg(p_mandat uuid, p_debut date, p_fin date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  m public.mandats; v_enc jsonb; v_dep jsonb; v_dgl jsonb; v_encaisse bigint; v_loyer bigint; v_dg bigint; v_depenses bigint; v_gli bigint;
  v_assiette bigint; v_ht integer; v_tva integer; v_net bigint;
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
  with enc as (
    select p.id, p.date_paiement, p.created_at, p.montant_cents, l.designation, b.id as bail_id,
           (select string_agg(trim(lo.prenom || ' ' || lo.nom), ' et ') from public.bail_parties bp join public.locataires lo on lo.id = bp.locataire_id where bp.bail_id = b.id) as locataire
      from public.paiements p join public.baux b on b.id = p.bail_id join public.lots l on l.id = b.lot_id
     where l.mandat_id = p_mandat and p.annule_le is null and p.objet = 'loyer' and p.origine = 'encaissement'
       and p.date_paiement between p_debut and p_fin
  ), imp as (
    select i.* from (select distinct bail_id from enc) x, lateral private.imputation_paiements(x.bail_id) i
  ), par as (
    select enc.*,
           coalesce((select sum(i.loyer_cents) from imp i where i.paiement_id = enc.id), 0) as loyer,
           coalesce((select jsonb_agg(jsonb_build_object('nature', i.nature, 'periode_debut', i.periode_debut, 'periode_fin', i.periode_fin,
                                                         'montant_cents', i.montant_cents, 'solde', i.solde) order by i.periode_debut, i.nature)
                       from imp i where i.paiement_id = enc.id and i.echeance_id is not null), '[]'::jsonb) as imputations,
           coalesce((select sum(i.montant_cents) from imp i where i.paiement_id = enc.id and i.echeance_id is null), 0) as avance
      from enc
  )
  select coalesce(jsonb_agg(jsonb_build_object('date', date_paiement, 'lot', designation, 'montant_cents', montant_cents, 'locataire', locataire,
                 'loyer_cents', loyer, 'charges_cents', montant_cents - loyer, 'imputations', imputations, 'avance_cents', avance)
                 order by date_paiement, created_at, id), '[]'::jsonb),
         coalesce(sum(montant_cents), 0), coalesce(sum(loyer), 0)
    into v_enc, v_encaisse, v_loyer
    from par;
  select coalesce(jsonb_agg(jsonb_build_object('date', p.date_paiement, 'lot', l.designation, 'montant_cents', p.montant_cents,
                 'locataire', (select string_agg(trim(lo.prenom || ' ' || lo.nom), ' et ') from public.bail_parties bp join public.locataires lo on lo.id = bp.locataire_id where bp.bail_id = b.id))
                 order by p.date_paiement, p.created_at, p.id), '[]'::jsonb),
         coalesce(sum(p.montant_cents), 0)
    into v_dgl, v_dg
    from public.paiements p join public.baux b on b.id = p.bail_id join public.lots l on l.id = b.lot_id
   where l.mandat_id = p_mandat and p.annule_le is null and p.objet = 'depot_garantie' and p.date_paiement between p_debut and p_fin;
  select coalesce(jsonb_agg(jsonb_build_object('date', x.date_paiement, 'lot', x.lot, 'libelle', x.libelle, 'montant_cents', x.montant_cents)
                 order by x.date_paiement, x.created_at), '[]'::jsonb), coalesce(sum(x.montant_cents), 0)
    into v_dep, v_depenses
    from private.depenses_du_mandat(p_mandat, p_debut, p_fin) x;
  -- Ce que le propriétaire supporte au titre de la garantie des loyers impayés (voir migration 43).
  select coalesce(sum(coalesce((x ->> 'facture_cents')::integer, (x ->> 'cotisation_cents')::integer)), 0) into v_gli
    from public.cotisations_gli k, jsonb_array_elements(k.detail -> 'lignes') x
   where k.organisation_id = m.organisation_id and k.statut <> 'annulee' and k.mois between date_trunc('month', p_debut)::date and p_fin
     and x ->> 'mandat_id' = p_mandat::text;
  -- Honoraires : pourcentage hors taxes de la base choisie au mandat. Dépôts de garantie exclus dans tous les cas.
  v_assiette := case m.base_honoraires when 'hors_charges' then v_loyer else v_encaisse end;
  v_ht := round(v_assiette * m.taux_honoraires / 100);
  v_tva := round(v_ht * m.taux_tva / 100);
  v_net := v_encaisse - v_ht - v_tva - v_depenses - v_gli;
  return jsonb_build_object('encaisse_cents', v_encaisse, 'depots_garantie_cents', v_dg, 'assiette_cents', v_assiette,
    'honoraires_ht_cents', v_ht, 'tva_cents', v_tva, 'depenses_cents', v_depenses, 'gli_cents', v_gli, 'net_cents', v_net,
    'reversement_cents', greatest(v_net, 0), 'taux_honoraires', m.taux_honoraires, 'taux_tva', m.taux_tva,
    'base_honoraires', m.base_honoraires, 'loyer_encaisse_cents', v_loyer, 'charges_encaissees_cents', v_encaisse - v_loyer,
    'depot_garantie_detenteur', m.depot_garantie_detenteur, 'depots_garantie', v_dgl,
    'encaissements', v_enc, 'depenses', v_dep);
end $$;

-- Validation : fige la base, le détenteur et le détail (les montants sont ceux de la simulation, jamais recalculés ensuite).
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
                          honoraires_ht_cents, tva_cents, depenses_cents, net_cents, reversement_cents, detail, base_honoraires, depot_garantie_detenteur, created_by)
  values (m.organisation_id, m.id, v_numero, p_debut, p_fin, (s ->> 'encaisse_cents')::integer, (s ->> 'depots_garantie_cents')::integer,
          (s ->> 'assiette_cents')::integer, (s ->> 'honoraires_ht_cents')::integer, (s ->> 'tva_cents')::integer, (s ->> 'depenses_cents')::integer,
          (s ->> 'net_cents')::integer, (s ->> 'reversement_cents')::integer,
          jsonb_build_object('encaissements', s -> 'encaissements', 'depenses', s -> 'depenses', 'taux_honoraires', m.taux_honoraires, 'taux_tva', m.taux_tva,
                             'base_honoraires', m.base_honoraires, 'loyer_encaisse_cents', (s ->> 'loyer_encaisse_cents')::integer,
                             'charges_encaissees_cents', (s ->> 'charges_encaissees_cents')::integer,
                             'depots_garantie', s -> 'depots_garantie', 'depot_garantie_detenteur', m.depot_garantie_detenteur),
          m.base_honoraires, m.depot_garantie_detenteur, (select auth.uid()))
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

-- Droits : mêmes règles que les autres fonctions publiques du module.
revoke execute on function public.creer_mandat_avec_options(uuid, date, numeric, numeric, text, text), public.modifier_options_mandat(uuid, text, text) from public, anon;
grant execute on function public.creer_mandat_avec_options(uuid, date, numeric, numeric, text, text), public.modifier_options_mandat(uuid, text, text) to authenticated, service_role;
