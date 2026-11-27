-- =============================================================================
-- Lots 3 et 4 — locations (locataires, baux), échéances, paiements.
-- -----------------------------------------------------------------------------
-- Toute écriture passe par des fonctions : elles contrôlent les règles du bail
-- et tiennent la comptabilité. Le navigateur ne fait que lire ces tables.
--   * Dépôt de garantie : plafonné pour les baux d'habitation (1 mois de loyer
--     hors charges en location vide, 2 mois en meublé, interdit en bail
--     mobilité) ; librement convenu hors habitation (loi du 6 juillet 1989,
--     art. 22 et 25-6 ; même règle que @lotier/bail-core).
--   * Échéances : une par mois, au prorata des jours le premier et le dernier
--     mois ; chacune écrit au grand livre (411 locataires / 706 loyers / 708
--     provisions). Le compte auxiliaire du locataire est son bail.
--   * Paiements : imputés sur la dette la plus ancienne ; tolérance d'un euro ;
--     jamais supprimés, annulés par contrepassation.
--   * Les données d'exemple restent hors comptabilité.
-- Codes : GF020 dépôt de garantie, GF021 bail, GF022 paiement.
-- =============================================================================

create type public.lot_type as enum ('appartement', 'maison', 'chambre', 'garage', 'parking', 'local_commercial', 'bureau', 'autre');
create type public.bail_type as enum ('vide', 'meuble', 'mobilite', 'etudiant', 'garage', 'commercial', 'professionnel');
create type public.charges_mode as enum ('provision', 'forfait');
create type public.terme as enum ('a_echoir', 'echu');
create type public.bail_statut as enum ('actif', 'termine');
create type public.partie_qualite as enum ('locataire', 'colocataire', 'garant');
create type public.paiement_mode as enum ('virement', 'cheque', 'especes', 'prelevement', 'autre');
create type public.paiement_payeur as enum ('locataire', 'caf', 'autre');

-- Fiche du logement : premiers champs utiles au bail (la suite au fil des lots).
alter table public.lots
  add column type       public.lot_type not null default 'appartement',
  add column meuble     boolean not null default false,
  add column surface_m2 numeric(7, 2) check (surface_m2 > 0),
  add column nb_pieces  integer check (nb_pieces > 0),
  add column dpe_classe text check (dpe_classe in ('A', 'B', 'C', 'D', 'E', 'F', 'G')),
  add column dpe_date   date;

create table public.locataires (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  civilite        text,
  prenom          text not null default '',
  nom             text not null check (length(trim(nom)) between 1 and 120),
  email           text,
  telephone       text,
  est_demo        boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index locataires_organisation_idx on public.locataires (organisation_id);

create table public.baux (
  id                   uuid primary key default gen_random_uuid(),
  organisation_id      uuid not null references public.organisations (id) on delete cascade,
  lot_id               uuid not null references public.lots (id) on delete restrict,
  type                 public.bail_type not null,
  date_debut           date not null,
  date_fin             date,
  loyer_cents          integer not null check (loyer_cents >= 0),
  charges_cents        integer not null default 0 check (charges_cents >= 0),
  mode_charges         public.charges_mode not null default 'provision',
  jour_echeance        integer not null default 1 check (jour_echeance between 1 and 28),
  terme                public.terme not null default 'a_echoir',
  depot_garantie_cents integer not null default 0 check (depot_garantie_cents >= 0),
  statut               public.bail_statut not null default 'actif',
  est_demo             boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (date_fin is null or date_fin >= date_debut),
  check (statut = 'actif' or date_fin is not null)
);
create index baux_organisation_idx on public.baux (organisation_id);
-- Un logement n'a qu'un bail actif à la fois.
create unique index baux_un_actif_par_lot on public.baux (lot_id) where statut = 'actif';

create table public.bail_parties (
  bail_id         uuid not null references public.baux (id) on delete cascade,
  locataire_id    uuid not null references public.locataires (id) on delete restrict,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  qualite         public.partie_qualite not null default 'locataire',
  primary key (bail_id, locataire_id)
);

create table public.echeances (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  bail_id         uuid not null references public.baux (id) on delete cascade,
  periode_debut   date not null,
  periode_fin     date not null,
  date_echeance   date not null,
  loyer_cents     integer not null check (loyer_cents >= 0),
  charges_cents   integer not null check (charges_cents >= 0),
  total_cents     integer generated always as (loyer_cents + charges_cents) stored,
  ecriture_id     uuid references public.ecritures (id),
  created_at      timestamptz not null default now(),
  unique (bail_id, periode_debut)
);
create index echeances_organisation_idx on public.echeances (organisation_id, periode_debut);

create table public.paiements (
  id                     uuid primary key default gen_random_uuid(),
  organisation_id        uuid not null references public.organisations (id) on delete cascade,
  bail_id                uuid not null references public.baux (id) on delete cascade,
  date_paiement          date not null,
  montant_cents          integer not null check (montant_cents > 0),
  mode                   public.paiement_mode not null default 'virement',
  payeur                 public.paiement_payeur not null default 'locataire',
  note                   text,
  ecriture_id            uuid references public.ecritures (id),
  annule_le              timestamptz,
  annulation_motif       text,
  annulation_ecriture_id uuid references public.ecritures (id),
  created_by             uuid default auth.uid(),
  created_at             timestamptz not null default now()
);
create index paiements_bail_idx on public.paiements (bail_id, date_paiement);

create trigger locataires_touch before update on public.locataires for each row execute function private.touch_updated_at();
create trigger baux_touch       before update on public.baux       for each row execute function private.touch_updated_at();
create trigger baux_journal      after insert or update or delete on public.baux      for each row execute function private.journaliser();
create trigger paiements_journal after insert or update or delete on public.paiements for each row execute function private.journaliser();

-- Comptabilité : écritures passées par le système -------------------------------------
-- Même garde-fous que public.creer_ecriture (équilibre, période), sans contrôle de rôle :
-- l'appelant est une fonction métier qui a déjà vérifié les droits.
create function private.passer_ecriture(p_org uuid, p_journal text, p_date date, p_libelle text, p_lignes jsonb,
                                        p_origine_type text, p_origine_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid; l jsonb;
begin
  insert into public.ecritures (organisation_id, journal_id, date_ecriture, libelle, origine_type, origine_id, created_by)
  select p_org, j.id, p_date, p_libelle, p_origine_type, p_origine_id, (select auth.uid())
    from public.journaux j where j.organisation_id = p_org and j.code = p_journal
  returning id into v_id;
  for l in select * from jsonb_array_elements(p_lignes) loop
    continue when coalesce((l ->> 'debit')::integer, 0) = 0 and coalesce((l ->> 'credit')::integer, 0) = 0;
    insert into public.ecriture_lignes (ecriture_id, organisation_id, compte_id, debit_cents, credit_cents, tiers_type, tiers_id)
    select v_id, p_org, c.id, coalesce((l ->> 'debit')::integer, 0), coalesce((l ->> 'credit')::integer, 0),
           (l ->> 'tiers_type')::public.tiers_type, (l ->> 'tiers_id')::uuid
      from public.comptes c where c.organisation_id = p_org and c.numero = l ->> 'compte';
  end loop;
  update public.ecritures set statut = 'validee' where id = v_id;
  return v_id;
end $$;

create function private.contrepasser_systeme(p_ecriture uuid, p_date date, p_libelle text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.ecritures; v_id uuid;
begin
  select * into v from public.ecritures where id = p_ecriture for update;
  insert into public.ecritures (organisation_id, journal_id, date_ecriture, libelle, origine_type, origine_id, contrepasse_de, created_by)
  values (v.organisation_id, v.journal_id, p_date, p_libelle, v.origine_type, v.origine_id, v.id, (select auth.uid()))
  returning id into v_id;
  insert into public.ecriture_lignes (ecriture_id, organisation_id, compte_id, libelle, debit_cents, credit_cents, tiers_type, tiers_id)
  select v_id, organisation_id, compte_id, libelle, credit_cents, debit_cents, tiers_type, tiers_id
    from public.ecriture_lignes where ecriture_id = v.id;
  update public.ecritures set statut = 'validee' where id = v_id;
  return v_id;
end $$;

-- Baux : contrôles ------------------------------------------------------------------------
create function private.verifier_bail() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_plafond integer;
begin
  if not exists (select 1 from public.lots where id = new.lot_id and organisation_id = new.organisation_id) then
    raise exception 'Ce logement n''appartient pas à ce compte.' using errcode = 'GF021';
  end if;
  -- Plafond du dépôt de garantie : baux d'habitation seulement.
  v_plafond := case new.type when 'vide' then new.loyer_cents when 'meuble' then 2 * new.loyer_cents
                             when 'etudiant' then 2 * new.loyer_cents when 'mobilite' then 0 end;
  if new.type = 'mobilite' and new.depot_garantie_cents > 0 then
    raise exception 'Un bail mobilité n''autorise aucun dépôt de garantie.' using errcode = 'GF020';
  end if;
  if v_plafond is not null and new.depot_garantie_cents > v_plafond then
    raise exception 'Dépôt de garantie trop élevé : il ne peut pas dépasser % mois de loyer hors charges (% €) pour ce type de bail.',
      case when new.type = 'vide' then 1 else 2 end, to_char(v_plafond / 100.0, 'FM999G999G990D00') using errcode = 'GF020';
  end if;
  return new;
end $$;
create trigger baux_controle before insert or update on public.baux
  for each row execute function private.verifier_bail();

-- Le statut du logement suit son bail.
create function private.suivre_bail() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.statut = 'actif' then
    update public.lots set statut = 'loue' where id = new.lot_id and statut = 'vacant';
  elsif not exists (select 1 from public.baux where lot_id = new.lot_id and statut = 'actif') then
    update public.lots set statut = 'vacant' where id = new.lot_id and statut = 'loue';
  end if;
  return null;
end $$;
create trigger baux_suivi after insert or update of statut on public.baux
  for each row execute function private.suivre_bail();

-- Échéances -------------------------------------------------------------------------------
create function private.generer_echeances_bail(p_bail uuid, p_jusqua date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  b public.baux; m date; v_deb date; v_fin date; v_jours integer; v_mois integer;
  v_loyer integer; v_charges integer; v_due date; v_id uuid; v_nb integer := 0;
begin
  select * into b from public.baux where id = p_bail;
  m := date_trunc('month', b.date_debut)::date;
  while m <= p_jusqua and (b.date_fin is null or m <= b.date_fin) loop
    v_deb := greatest(m, b.date_debut);
    v_fin := least((m + interval '1 month - 1 day')::date, coalesce(b.date_fin, 'infinity'::date));
    v_mois := extract(day from (m + interval '1 month - 1 day'))::integer;
    v_jours := v_fin - v_deb + 1;
    -- Prorata au jour près, arrondi au centime le plus proche (mois entier : montant exact).
    v_loyer := round(b.loyer_cents::numeric * v_jours / v_mois);
    v_charges := round(b.charges_cents::numeric * v_jours / v_mois);
    v_due := case b.terme when 'a_echoir' then greatest(v_deb, m + (b.jour_echeance - 1))
                          else (m + interval '1 month')::date + (b.jour_echeance - 1) end;
    insert into public.echeances (organisation_id, bail_id, periode_debut, periode_fin, date_echeance, loyer_cents, charges_cents)
    values (b.organisation_id, b.id, v_deb, v_fin, v_due, v_loyer, v_charges)
    on conflict (bail_id, periode_debut) do nothing returning id into v_id;
    if v_id is not null then
      v_nb := v_nb + 1;
      if not b.est_demo and v_loyer + v_charges > 0 then
        update public.echeances set ecriture_id = private.passer_ecriture(
          b.organisation_id, 'VT', v_due, 'Loyer du ' || to_char(v_deb, 'DD/MM/YYYY') || ' au ' || to_char(v_fin, 'DD/MM/YYYY'),
          jsonb_build_array(
            jsonb_build_object('compte', '411', 'debit', v_loyer + v_charges, 'tiers_type', 'locataire', 'tiers_id', b.id),
            jsonb_build_object('compte', '706', 'credit', v_loyer),
            jsonb_build_object('compte', '708', 'credit', v_charges)),
          'echeance', v_id) where id = v_id;
      end if;
    end if;
    v_id := null;
    m := (m + interval '1 month')::date;
  end loop;
  return v_nb;
end $$;

-- Génère les échéances manquantes de tous les baux actifs du compte, avec deux semaines d'avance.
create function public.generer_echeances(p_org uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_nb integer := 0; r record;
begin
  if not private.peut_lire(p_org) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  for r in select id from public.baux where organisation_id = p_org and statut = 'actif' loop
    v_nb := v_nb + private.generer_echeances_bail(r.id, current_date + 14);
  end loop;
  return v_nb;
end $$;

-- Locations ---------------------------------------------------------------------------------
-- p_locataire : { "id": "…" } pour un locataire existant, sinon { civilite, prenom, nom, email, telephone }
-- p_bail      : { type, date_debut, loyer_cents, charges_cents, mode_charges, jour_echeance, terme, depot_garantie_cents }
create function public.creer_location(p_org uuid, p_lot uuid, p_locataire jsonb, p_bail jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_locataire uuid; v_bail uuid; v_demo boolean := coalesce(current_setting('gestion.exemple', true), '') = 'oui';
begin
  if not private.peut_gerer(p_org) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if exists (select 1 from public.baux where lot_id = p_lot and statut = 'actif') then
    raise exception 'Ce logement a déjà un bail en cours. Terminez-le avant d''en créer un autre.' using errcode = 'GF021';
  end if;
  if p_locataire ? 'id' then
    select id into v_locataire from public.locataires where id = (p_locataire ->> 'id')::uuid and organisation_id = p_org;
    if v_locataire is null then
      raise exception 'Locataire introuvable.' using errcode = 'GF021';
    end if;
  else
    insert into public.locataires (organisation_id, civilite, prenom, nom, email, telephone, est_demo)
    values (p_org, p_locataire ->> 'civilite', coalesce(trim(p_locataire ->> 'prenom'), ''), trim(p_locataire ->> 'nom'),
            nullif(trim(p_locataire ->> 'email'), ''), nullif(trim(p_locataire ->> 'telephone'), ''), v_demo)
    returning id into v_locataire;
  end if;
  insert into public.baux (organisation_id, lot_id, type, date_debut, loyer_cents, charges_cents, mode_charges,
                           jour_echeance, terme, depot_garantie_cents, est_demo)
  values (p_org, p_lot, (p_bail ->> 'type')::public.bail_type, (p_bail ->> 'date_debut')::date,
          (p_bail ->> 'loyer_cents')::integer, coalesce((p_bail ->> 'charges_cents')::integer, 0),
          coalesce((p_bail ->> 'mode_charges')::public.charges_mode, 'provision'),
          coalesce((p_bail ->> 'jour_echeance')::integer, 1), coalesce((p_bail ->> 'terme')::public.terme, 'a_echoir'),
          coalesce((p_bail ->> 'depot_garantie_cents')::integer, 0), v_demo)
  returning id into v_bail;
  insert into public.bail_parties (bail_id, locataire_id, organisation_id) values (v_bail, v_locataire, p_org);
  perform private.generer_echeances_bail(v_bail, current_date + 14);
  return v_bail;
end $$;

-- Fin de bail : les échéances postérieures sont retirées (leurs écritures contrepassées),
-- la dernière est recalculée au prorata.
create function public.terminer_bail(p_bail uuid, p_date_fin date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.baux; e record;
begin
  select * into b from public.baux where id = p_bail for update;
  if b.id is null or not private.peut_gerer(b.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if p_date_fin < b.date_debut then
    raise exception 'La date de fin précède le début du bail.' using errcode = 'GF021';
  end if;
  for e in select * from public.echeances where bail_id = p_bail and periode_fin > p_date_fin loop
    if e.ecriture_id is not null then
      perform private.contrepasser_systeme(e.ecriture_id, current_date, 'Fin de bail au ' || to_char(p_date_fin, 'DD/MM/YYYY'));
    end if;
    delete from public.echeances where id = e.id;
  end loop;
  update public.baux set date_fin = p_date_fin, statut = case when p_date_fin < current_date then 'termine' else 'actif' end::public.bail_statut
   where id = p_bail;
  perform private.generer_echeances_bail(p_bail, least(p_date_fin, current_date + 14));
end $$;

-- Une erreur de saisie se supprime tant que le bail n'a aucun paiement ; sinon il se termine.
create function public.supprimer_bail(p_bail uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.baux; e record;
begin
  select * into b from public.baux where id = p_bail for update;
  if b.id is null or not private.peut_gerer(b.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if exists (select 1 from public.paiements where bail_id = p_bail) then
    raise exception 'Ce bail a des paiements : il ne se supprime pas, il se termine.' using errcode = 'GF021';
  end if;
  for e in select ecriture_id from public.echeances where bail_id = p_bail and ecriture_id is not null loop
    perform private.contrepasser_systeme(e.ecriture_id, current_date, 'Bail supprimé (erreur de saisie)');
  end loop;
  delete from public.baux where id = p_bail;
end $$;

-- Paiements -----------------------------------------------------------------------------------
create function public.enregistrer_paiement(p_bail uuid, p_montant_cents integer, p_date date,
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
      jsonb_build_array(jsonb_build_object('compte', '512', 'debit', p_montant_cents),
                        jsonb_build_object('compte', '411', 'credit', p_montant_cents, 'tiers_type', 'locataire', 'tiers_id', b.id)),
      'paiement', v_id) where id = v_id;
  end if;
  return v_id;
end $$;

create function public.annuler_paiement(p_paiement uuid, p_motif text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.paiements;
begin
  select * into p from public.paiements where id = p_paiement for update;
  if p.id is null or not private.peut_gerer(p.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if p.annule_le is not null then
    raise exception 'Ce paiement est déjà annulé.' using errcode = 'GF022';
  end if;
  update public.paiements
     set annule_le = now(), annulation_motif = nullif(trim(p_motif), ''),
         annulation_ecriture_id = case when p.ecriture_id is not null
           then private.contrepasser_systeme(p.ecriture_id, current_date, 'Annulation de paiement' || coalesce(' : ' || nullif(trim(p_motif), ''), '')) end
   where id = p_paiement;
end $$;

-- État des échéances : les paiements du bail s'imputent sur la dette la plus ancienne.
-- Tolérance d'un euro : une échéance à laquelle il manque 1 € au plus est payée.
create view public.echeances_etat with (security_invoker = true) as
  with recu as (
    select bail_id, sum(montant_cents)::bigint as total from public.paiements where annule_le is null group by bail_id
  ), calc as (
    select e.*, b.lot_id,
           greatest(0, least(e.total_cents::bigint,
             coalesce(r.total, 0) - (sum(e.total_cents) over (partition by e.bail_id order by e.periode_debut) - e.total_cents)))::integer as paye_cents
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

-- Une quittance ne se délivre que pour une échéance entièrement payée ; sinon c'est un reçu.
create function public.quittance_possible(p_echeance uuid) returns boolean
language sql stable security invoker set search_path = '' as $$
  select coalesce((select statut = 'paye' from public.echeances_etat where id = p_echeance), false)
$$;

-- Solde du bail : positif = le locataire doit.
create view public.baux_soldes with (security_invoker = true) as
  select b.id as bail_id, b.organisation_id,
         coalesce((select sum(total_cents) from public.echeances e where e.bail_id = b.id), 0)::bigint as appele_cents,
         coalesce((select sum(montant_cents) from public.paiements p where p.bail_id = b.id and p.annule_le is null), 0)::bigint as recu_cents,
         (coalesce((select sum(total_cents) from public.echeances e where e.bail_id = b.id), 0)
          - coalesce((select sum(montant_cents) from public.paiements p where p.bail_id = b.id and p.annule_le is null), 0))::bigint as solde_cents
    from public.baux b;

-- Données d'exemple : une location complète, hors comptabilité --------------------------------
create or replace function public.charger_exemple(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_lot uuid; v_bail uuid; v_debut date := (date_trunc('month', current_date) - interval '5 months')::date;
begin
  if not private.peut_gerer(p_org) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if exists (select 1 from public.lots where organisation_id = p_org and est_demo) then
    return;
  end if;
  perform set_config('gestion.exemple', 'oui', true);
  insert into public.lots (organisation_id, designation, adresse, code_postal, ville, statut, est_demo, type, surface_m2, nb_pieces)
  values (p_org, 'Appartement T2', '12 rue des Lilas', '69003', 'Lyon', 'vacant', true, 'appartement', 46, 2)
  returning id into v_lot;
  insert into public.lots (organisation_id, designation, adresse, code_postal, ville, statut, est_demo, type, meuble, surface_m2, nb_pieces)
  values (p_org, 'Studio meublé', '4 place du Marché', '69100', 'Villeurbanne', 'vacant', true, 'appartement', true, 22, 1);
  v_bail := public.creer_location(p_org, v_lot,
    jsonb_build_object('civilite', 'Mme', 'prenom', 'Camille', 'nom', 'Durand (exemple)'),
    jsonb_build_object('type', 'vide', 'date_debut', v_debut, 'loyer_cents', 60000, 'charges_cents', 5000, 'depot_garantie_cents', 60000));
  -- Cinq mois payés à l'heure ; le mois en cours reste à encaisser.
  insert into public.paiements (organisation_id, bail_id, date_paiement, montant_cents, mode, payeur, created_by)
  select p_org, v_bail, least(e.date_echeance + 2, current_date), e.total_cents, 'virement', 'locataire', (select auth.uid())
    from public.echeances e where e.bail_id = v_bail and e.periode_debut < date_trunc('month', current_date);
  perform set_config('gestion.exemple', '', true);
end $$;

create or replace function public.supprimer_exemple(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.peut_gerer(p_org) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  delete from public.baux where organisation_id = p_org and est_demo;
  delete from public.locataires where organisation_id = p_org and est_demo;
  delete from public.lots where organisation_id = p_org and est_demo;
end $$;

-- =============================================================================
-- Règles d'accès (RLS) : lecture pour l'équipe de gestion, écriture par les fonctions.
-- =============================================================================
alter table public.locataires   enable row level security;
alter table public.baux         enable row level security;
alter table public.bail_parties enable row level security;
alter table public.echeances    enable row level security;
alter table public.paiements    enable row level security;

revoke all on public.locataires, public.baux, public.bail_parties, public.echeances, public.paiements,
              public.echeances_etat, public.baux_soldes from anon, authenticated;
grant select, update on public.locataires to authenticated;
grant select on public.baux, public.bail_parties, public.echeances, public.paiements,
                public.echeances_etat, public.baux_soldes to authenticated;
grant all on public.locataires, public.baux, public.bail_parties, public.echeances, public.paiements,
             public.echeances_etat, public.baux_soldes to service_role;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;

create policy locataires_lecture on public.locataires for select to authenticated using (private.peut_lire(organisation_id));
create policy locataires_modification on public.locataires for update to authenticated
  using (private.peut_gerer(organisation_id)) with check (private.peut_gerer(organisation_id));
create policy baux_lecture on public.baux for select to authenticated using (private.peut_lire(organisation_id));
create policy parties_lecture on public.bail_parties for select to authenticated using (private.peut_lire(organisation_id));
create policy echeances_lecture on public.echeances for select to authenticated using (private.peut_lire(organisation_id));
create policy paiements_lecture on public.paiements for select to authenticated using (private.peut_lire(organisation_id));
