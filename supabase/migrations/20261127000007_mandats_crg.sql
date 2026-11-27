-- =============================================================================
-- Édition Pro — propriétaires mandants, mandats, honoraires, comptes rendus de gestion.
-- -----------------------------------------------------------------------------
-- Comptabilité d'un logement sous mandat : les fonds sont ceux du propriétaire.
--   loyer appelé        411 locataire  →  404 propriétaire (compte auxiliaire : le mandat)
--   loyer encaissé      5121 banque des fonds mandants  →  411
--   dépôt de garantie   banque  →  165 (hors assiette des honoraires, ne solde aucun loyer)
--   dépense             404  →  5121
--   CRG validé          404  →  7061 honoraires HT + 44571 TVA ; 404 → 5121 reversement
-- Le CRG se calcule sur les ENCAISSEMENTS de la période, hors dépôts de garantie.
-- Codes : GF040 mandat, GF041 CRG.
-- =============================================================================

create function private.exiger_fonctionnalite(p_org uuid, p_code text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.abonnements a join public.plan_fonctionnalites pf on pf.plan_code = a.plan_code
                  where a.organisation_id = p_org and pf.fonctionnalite_code = p_code
                    and a.statut in ('actif', 'essai') and (a.statut <> 'essai' or a.essai_fin >= current_date)) then
    raise exception 'Cette fonction fait partie de l''offre Pro Agence.' using errcode = 'GF004';
  end if;
end $$;

create table public.proprietaires (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  civilite        text,
  prenom          text not null default '',
  nom             text not null check (length(trim(nom)) between 1 and 160),   -- nom ou raison sociale
  email           text,
  telephone       text,
  adresse         text,
  code_postal     text,
  ville           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index proprietaires_organisation_idx on public.proprietaires (organisation_id);
create trigger proprietaires_touch before update on public.proprietaires for each row execute function private.touch_updated_at();

create table public.mandats (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null references public.organisations (id) on delete cascade,
  proprietaire_id  uuid not null references public.proprietaires (id) on delete restrict,
  -- Numéro d'ordre au registre des mandats : continu, par agence, jamais réutilisé.
  numero           integer not null,
  date_debut       date not null,
  date_fin         date,
  taux_honoraires  numeric(5, 2) not null check (taux_honoraires between 0 and 30),   -- % hors taxes des encaissements
  taux_tva         numeric(5, 2) not null default 20 check (taux_tva between 0 and 30),
  created_at       timestamptz not null default now(),
  unique (organisation_id, numero)
);
create trigger mandats_journal after insert or update or delete on public.mandats for each row execute function private.journaliser();

alter table public.lots add column mandat_id uuid references public.mandats (id) on delete restrict;
alter table public.paiements add column objet text not null default 'loyer' check (objet in ('loyer', 'depot_garantie'));

create table public.crg (
  id                    uuid primary key default gen_random_uuid(),
  organisation_id       uuid not null references public.organisations (id) on delete cascade,
  mandat_id             uuid not null references public.mandats (id) on delete restrict,
  numero                integer not null,
  periode_debut         date not null,
  periode_fin           date not null,
  encaisse_cents        integer not null,   -- loyers et charges encaissés, hors dépôts de garantie
  depots_garantie_cents integer not null,   -- pour information
  assiette_cents        integer not null,
  honoraires_ht_cents   integer not null,
  tva_cents             integer not null,
  depenses_cents        integer not null,
  net_cents             integer not null,   -- peut être négatif : mandat débiteur
  reversement_cents     integer not null,
  detail                jsonb not null,
  statut                text not null default 'valide' check (statut in ('valide', 'annule')),
  ecriture_honoraires   uuid references public.ecritures (id),
  ecriture_reversement  uuid references public.ecritures (id),
  created_by            uuid default auth.uid(),
  created_at            timestamptz not null default now(),
  unique (organisation_id, numero),
  check (periode_fin >= periode_debut)
);
create trigger crg_journal after insert or update or delete on public.crg for each row execute function private.journaliser();

-- Propriétaires et mandats -----------------------------------------------------------
create function public.creer_proprietaire(p_org uuid, p_donnees jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  perform private.exiger_fonctionnalite(p_org, 'mandats');
  insert into public.proprietaires (organisation_id, civilite, prenom, nom, email, telephone, adresse, code_postal, ville)
  values (p_org, p_donnees ->> 'civilite', coalesce(trim(p_donnees ->> 'prenom'), ''), trim(p_donnees ->> 'nom'),
          nullif(trim(p_donnees ->> 'email'), ''), nullif(trim(p_donnees ->> 'telephone'), ''),
          nullif(trim(p_donnees ->> 'adresse'), ''), nullif(trim(p_donnees ->> 'code_postal'), ''), nullif(trim(p_donnees ->> 'ville'), ''))
  returning id into v_id;
  return v_id;
end $$;

create function public.creer_mandat(p_proprietaire uuid, p_date_debut date, p_taux numeric, p_tva numeric) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_id uuid; v_numero integer;
begin
  select organisation_id into v_org from public.proprietaires where id = p_proprietaire;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  perform private.exiger_fonctionnalite(v_org, 'mandats');
  if p_taux is null or p_taux < 0 or p_taux > 30 then
    raise exception 'Le taux d''honoraires se situe entre 0 et 30 %%.' using errcode = 'GF040';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_org::text, 44));
  select coalesce(max(numero), 0) + 1 into v_numero from public.mandats where organisation_id = v_org;
  insert into public.mandats (organisation_id, proprietaire_id, numero, date_debut, taux_honoraires, taux_tva)
  values (v_org, p_proprietaire, v_numero, p_date_debut, p_taux, coalesce(p_tva, 20)) returning id into v_id;
  return v_id;
end $$;

-- Un logement se rattache à son mandat avant sa première location : ses écritures en dépendent.
create function public.rattacher_lot(p_lot uuid, p_mandat uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.lots where id = p_lot;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if p_mandat is not null and not exists (select 1 from public.mandats where id = p_mandat and organisation_id = v_org) then
    raise exception 'Mandat introuvable.' using errcode = 'GF040';
  end if;
  if exists (select 1 from public.baux where lot_id = p_lot and not est_demo) then
    raise exception 'Ce logement a déjà une location : son mandat ne se change plus ici.' using errcode = 'GF040';
  end if;
  update public.lots set mandat_id = p_mandat where id = p_lot;
end $$;

create function private.mandat_du_bail(p_bail uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select l.mandat_id from public.baux b join public.lots l on l.id = b.lot_id where b.id = p_bail
$$;

-- Écritures : les comptes dépendent du mandat ------------------------------------------
create or replace function private.generer_echeances_bail(p_bail uuid, p_jusqua date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  b public.baux; m date; v_deb date; v_fin date; v_jours integer; v_mois integer; v_mandat uuid;
  v_loyer integer; v_charges integer; v_due date; v_id uuid; v_nb integer := 0;
begin
  select * into b from public.baux where id = p_bail;
  v_mandat := private.mandat_du_bail(p_bail);
  m := date_trunc('month', b.date_debut)::date;
  while m <= p_jusqua and (b.date_fin is null or m <= b.date_fin) loop
    v_deb := greatest(m, b.date_debut);
    v_fin := least((m + interval '1 month - 1 day')::date, coalesce(b.date_fin, 'infinity'::date));
    v_mois := extract(day from (m + interval '1 month - 1 day'))::integer;
    v_jours := v_fin - v_deb + 1;
    v_loyer := round(b.loyer_cents::numeric * v_jours / v_mois);
    v_charges := round(b.charges_cents::numeric * v_jours / v_mois);
    v_due := case b.terme when 'a_echoir' then greatest(v_deb, m + (b.jour_echeance - 1))
                          else (m + interval '1 month')::date + (b.jour_echeance - 1) end;
    insert into public.echeances (organisation_id, bail_id, periode_debut, periode_fin, date_echeance, loyer_cents, charges_cents)
    values (b.organisation_id, b.id, v_deb, v_fin, v_due, v_loyer, v_charges)
    on conflict (bail_id, periode_debut, nature) do nothing returning id into v_id;
    if v_id is not null then
      v_nb := v_nb + 1;
      if not b.est_demo and v_loyer + v_charges > 0 then
        update public.echeances set ecriture_id = private.passer_ecriture(
          b.organisation_id, 'VT', v_due, 'Loyer du ' || to_char(v_deb, 'DD/MM/YYYY') || ' au ' || to_char(v_fin, 'DD/MM/YYYY'),
          jsonb_build_array(jsonb_build_object('compte', '411', 'debit', v_loyer + v_charges, 'tiers_type', 'locataire', 'tiers_id', b.id))
          || case when v_mandat is not null
               then jsonb_build_array(jsonb_build_object('compte', '404', 'credit', v_loyer + v_charges, 'tiers_type', 'proprietaire', 'tiers_id', v_mandat))
               else jsonb_build_array(jsonb_build_object('compte', '706', 'credit', v_loyer), jsonb_build_object('compte', '708', 'credit', v_charges)) end,
          'echeance', v_id) where id = v_id;
      end if;
    end if;
    v_id := null;
    m := (m + interval '1 month')::date;
  end loop;
  return v_nb;
end $$;

create or replace function public.enregistrer_paiement(p_bail uuid, p_montant_cents integer, p_date date,
  p_mode public.paiement_mode, p_payeur public.paiement_payeur, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b public.baux; v_id uuid;
begin
  select * into b from public.baux where id = p_bail;
  if b.id is null or not private.peut_gerer(b.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if coalesce(p_montant_cents, 0) <= 0 then
    raise exception 'Le montant du paiement doit être supérieur à zéro.' using errcode = 'GF022';
  end if;
  if p_date > current_date then
    raise exception 'Un paiement ne peut pas être daté dans le futur.' using errcode = 'GF022';
  end if;
  insert into public.paiements (organisation_id, bail_id, date_paiement, montant_cents, mode, payeur, note, created_by)
  values (b.organisation_id, b.id, p_date, p_montant_cents, coalesce(p_mode, 'virement'), coalesce(p_payeur, 'locataire'),
          nullif(trim(p_note), ''), (select auth.uid()))
  returning id into v_id;
  if not b.est_demo then
    update public.paiements set ecriture_id = private.passer_ecriture(b.organisation_id, 'BQ', p_date, 'Paiement de loyer',
      jsonb_build_array(jsonb_build_object('compte', case when private.mandat_du_bail(b.id) is not null then '5121' else '512' end, 'debit', p_montant_cents),
                        jsonb_build_object('compte', '411', 'credit', p_montant_cents, 'tiers_type', 'locataire', 'tiers_id', b.id)),
      'paiement', v_id) where id = v_id;
  end if;
  return v_id;
end $$;

-- Dépôt de garantie : encaissé à part. Il ne solde aucun loyer et sort de l'assiette des honoraires.
create function public.enregistrer_depot_garantie(p_bail uuid, p_montant_cents integer, p_date date, p_mode public.paiement_mode) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b public.baux; v_id uuid;
begin
  select * into b from public.baux where id = p_bail;
  if b.id is null or not private.peut_gerer(b.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if coalesce(p_montant_cents, 0) <= 0 or p_date > current_date then
    raise exception 'Le montant doit être supérieur à zéro et la date ne peut pas être dans le futur.' using errcode = 'GF022';
  end if;
  if p_montant_cents + coalesce((select sum(montant_cents) from public.paiements where bail_id = p_bail and objet = 'depot_garantie' and annule_le is null), 0)
     > b.depot_garantie_cents then
    raise exception 'Ce versement dépasse le dépôt de garantie prévu au bail (% €).', to_char(b.depot_garantie_cents / 100.0, 'FM999G999G990D00')
      using errcode = 'GF022';
  end if;
  insert into public.paiements (organisation_id, bail_id, date_paiement, montant_cents, mode, payeur, note, objet, created_by)
  values (b.organisation_id, b.id, p_date, p_montant_cents, coalesce(p_mode, 'virement'), 'locataire', 'Dépôt de garantie', 'depot_garantie', (select auth.uid()))
  returning id into v_id;
  if not b.est_demo then
    update public.paiements set ecriture_id = private.passer_ecriture(b.organisation_id, 'BQ', p_date, 'Dépôt de garantie reçu',
      jsonb_build_array(jsonb_build_object('compte', case when private.mandat_du_bail(b.id) is not null then '5121' else '512' end, 'debit', p_montant_cents),
                        jsonb_build_object('compte', '165', 'credit', p_montant_cents, 'tiers_type', 'locataire', 'tiers_id', b.id)),
      'depot_garantie', v_id) where id = v_id;
  end if;
  return v_id;
end $$;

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

-- Les dépôts de garantie ne soldent aucun loyer.
create or replace view public.echeances_etat with (security_invoker = true) as
  with recu as (
    select bail_id, sum(montant_cents)::bigint as total from public.paiements where annule_le is null and objet = 'loyer' group by bail_id
  ), calc as (
    select e.*, b.lot_id,
           greatest(0, least(e.total_cents::bigint,
             coalesce(r.total, 0) - (sum(e.total_cents) over (partition by e.bail_id order by e.periode_debut, e.nature) - e.total_cents)))::integer as paye_cents
      from public.echeances e
      join public.baux b on b.id = e.bail_id
      left join recu r on r.bail_id = e.bail_id
  )
  select calc.*, (total_cents - paye_cents) as reste_cents,
         case when total_cents - paye_cents <= 100 then 'paye'
              when paye_cents > 0 then 'partiel'
              when date_echeance < current_date then 'en_retard'
              else 'en_attente' end as statut,
         (total_cents - paye_cents > 100 and date_echeance < current_date) as en_retard
    from calc;
create or replace view public.baux_soldes with (security_invoker = true) as
  select b.id as bail_id, b.organisation_id,
         coalesce((select sum(total_cents) from public.echeances e where e.bail_id = b.id), 0)::bigint as appele_cents,
         coalesce((select sum(montant_cents) from public.paiements p where p.bail_id = b.id and p.annule_le is null and p.objet = 'loyer'), 0)::bigint as recu_cents,
         (coalesce((select sum(total_cents) from public.echeances e where e.bail_id = b.id), 0)
          - coalesce((select sum(montant_cents) from public.paiements p where p.bail_id = b.id and p.annule_le is null and p.objet = 'loyer'), 0))::bigint as solde_cents
    from public.baux b;

-- Compte rendu de gestion ------------------------------------------------------------------
create function public.simuler_crg(p_mandat uuid, p_debut date, p_fin date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  m public.mandats; v_enc jsonb; v_dep jsonb; v_encaisse bigint; v_dg bigint; v_depenses bigint; v_ht integer; v_tva integer; v_net bigint;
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
  -- Honoraires : pourcentage hors taxes des encaissements, dépôts de garantie exclus.
  v_ht := round(v_encaisse * m.taux_honoraires / 100);
  v_tva := round(v_ht * m.taux_tva / 100);
  v_net := v_encaisse - v_ht - v_tva - v_depenses;
  return jsonb_build_object('encaisse_cents', v_encaisse, 'depots_garantie_cents', v_dg, 'assiette_cents', v_encaisse,
    'honoraires_ht_cents', v_ht, 'tva_cents', v_tva, 'depenses_cents', v_depenses, 'net_cents', v_net,
    'reversement_cents', greatest(v_net, 0), 'taux_honoraires', m.taux_honoraires, 'taux_tva', m.taux_tva,
    'encaissements', v_enc, 'depenses', v_dep);
end $$;

create function public.valider_crg(p_mandat uuid, p_debut date, p_fin date) returns uuid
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

create function public.annuler_crg(p_crg uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.crg;
begin
  select * into c from public.crg where id = p_crg for update;
  if c.id is null or not private.peut_comptabiliser(c.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if c.statut <> 'valide' then raise exception 'Ce compte rendu est déjà annulé.' using errcode = 'GF041'; end if;
  if exists (select 1 from public.crg where mandat_id = c.mandat_id and statut = 'valide' and periode_debut > c.periode_fin) then
    raise exception 'Un compte rendu plus récent existe pour ce mandat : annulez-le d''abord.' using errcode = 'GF041';
  end if;
  if c.ecriture_honoraires is not null then perform private.contrepasser_systeme(c.ecriture_honoraires, current_date, 'Annulation du CRG n° ' || c.numero); end if;
  if c.ecriture_reversement is not null then perform private.contrepasser_systeme(c.ecriture_reversement, current_date, 'Annulation du CRG n° ' || c.numero); end if;
  update public.crg set statut = 'annule' where id = p_crg;
end $$;

-- =============================================================================
-- Règles d'accès (RLS)
-- =============================================================================
alter table public.proprietaires enable row level security;
alter table public.mandats       enable row level security;
alter table public.crg           enable row level security;
revoke all on public.proprietaires, public.mandats, public.crg, public.echeances_etat, public.baux_soldes from anon, authenticated;
grant select, update on public.proprietaires to authenticated;
grant select on public.mandats, public.crg, public.echeances_etat, public.baux_soldes to authenticated;
grant all on public.proprietaires, public.mandats, public.crg to service_role;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;

create policy proprietaires_lecture on public.proprietaires for select to authenticated using (private.peut_lire(organisation_id));
create policy proprietaires_modification on public.proprietaires for update to authenticated
  using (private.peut_gerer(organisation_id)) with check (private.peut_gerer(organisation_id));
create policy mandats_lecture on public.mandats for select to authenticated using (private.peut_lire(organisation_id));
create policy crg_lecture on public.crg for select to authenticated using (private.peut_lire(organisation_id));
