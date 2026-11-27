-- =============================================================================
-- Lot 5 — indices, révision du loyer, dépenses, régularisation des charges.
-- -----------------------------------------------------------------------------
-- Révision (loi du 6 juillet 1989, art. 17-1 ; règles lues sur Service-Public.fr,
-- fiche F1311 vérifiée le 8 août 2025) :
--   nouveau loyer = loyer × IRL du trimestre de référence ÷ IRL du même
--   trimestre de l'année précédente, arrondi au centime ;
--   une révision par an, demandée dans l'année qui suit sa date, jamais
--   rétroactive (une année non demandée est perdue) ;
--   aucune hausse pour un logement classé F ou G (même règle que bail-core).
-- Régularisation : charges récupérables payées sur la période − provisions
-- appelées. Un trop-perçu est crédité au locataire ; un complément est appelé.
-- Codes : GF030 révision, GF031 dépenses et régularisation.
-- =============================================================================

-- Indices de référence, communs à tous les comptes -----------------------------
create table public.indices (
  code      text not null default 'IRL' check (code in ('IRL', 'ILC', 'ILAT', 'ICC')),
  zone      text not null default 'metropole' check (zone in ('metropole', 'corse', 'outre_mer')),
  annee     integer not null check (annee between 1990 and 2100),
  trimestre integer not null check (trimestre between 1 and 4),
  valeur    numeric(7, 2) not null check (valeur > 0),
  publie_le date not null,
  source    text,
  primary key (code, zone, annee, trimestre)
);
-- Valeurs de l'IRL en métropole, relevées sur Service-Public.fr (fiche F13723, vérifiée le 15/10/2026).
-- Le 3e trimestre 2024 se déduit de la variation annuelle publiée (+0,87 %).
insert into public.indices (code, zone, annee, trimestre, valeur, publie_le, source) values
  ('IRL', 'metropole', 2024, 3, 144.51, '2024-10-15', 'Service-Public.fr F13723'),
  ('IRL', 'metropole', 2025, 2, 146.68, '2025-07-11', 'Service-Public.fr F13723'),
  ('IRL', 'metropole', 2025, 3, 145.77, '2025-10-15', 'Service-Public.fr F13723'),
  ('IRL', 'metropole', 2025, 4, 145.78, '2026-01-15', 'Service-Public.fr F13723'),
  ('IRL', 'metropole', 2026, 1, 146.60, '2026-04-15', 'Service-Public.fr F13723'),
  ('IRL', 'metropole', 2026, 2, 148.37, '2026-07-10', 'Service-Public.fr F13723'),
  ('IRL', 'metropole', 2026, 3, 148.06, '2026-10-15', 'Service-Public.fr F13723');

-- L'administrateur de la plateforme enregistre chaque nouvel indice à sa publication.
create function public.admin_enregistrer_indice(p_code text, p_zone text, p_annee integer, p_trimestre integer, p_valeur numeric, p_publie_le date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_admin_plateforme() then
    raise exception 'Action réservée à l''administration de la plateforme.' using errcode = '42501';
  end if;
  insert into public.indices (code, zone, annee, trimestre, valeur, publie_le, source)
  values (p_code, p_zone, p_annee, p_trimestre, p_valeur, p_publie_le, 'Saisie de l''administrateur')
  on conflict (code, zone, annee, trimestre) do update set valeur = excluded.valeur, publie_le = excluded.publie_le, source = excluded.source;
end $$;

-- Baux : révision ----------------------------------------------------------------
alter table public.baux
  add column revision_clause    boolean not null default true,
  add column irl_trimestre      integer check (irl_trimestre between 1 and 4),
  add column prochaine_revision date;
update public.baux set prochaine_revision = (date_debut + interval '1 year')::date where prochaine_revision is null;

create function private.preparer_bail() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.prochaine_revision := coalesce(new.prochaine_revision, (new.date_debut + interval '1 year')::date);
  -- Trimestre de référence par défaut : le dernier indice publié à l'entrée, s'il est connu.
  if new.irl_trimestre is null then
    select trimestre into new.irl_trimestre from public.indices
     where code = 'IRL' and zone = 'metropole' and publie_le <= new.date_debut and publie_le > new.date_debut - 200
     order by publie_le desc limit 1;
  end if;
  return new;
end $$;
create trigger baux_preparation before insert on public.baux for each row execute function private.preparer_bail();

create table public.revisions (
  id                  uuid primary key default gen_random_uuid(),
  organisation_id     uuid not null references public.organisations (id) on delete cascade,
  bail_id             uuid not null references public.baux (id) on delete cascade,
  date_revision       date not null,          -- la date anniversaire révisée
  demandee_le         date not null default current_date,
  trimestre           integer not null,
  annee_ancienne      integer not null,
  annee_nouvelle      integer not null,
  indice_ancien       numeric(7, 2) not null,
  indice_nouveau      numeric(7, 2) not null,
  ancien_loyer_cents  integer not null,
  nouveau_loyer_cents integer not null,
  annulee_le          timestamptz,
  created_by          uuid default auth.uid(),
  created_at          timestamptz not null default now()
);
create index revisions_bail_idx on public.revisions (bail_id, created_at);
create trigger revisions_journal after insert or update or delete on public.revisions for each row execute function private.journaliser();

-- Échéances et paiements : la régularisation s'y inscrit ----------------------------
alter table public.echeances add column nature text not null default 'loyer' check (nature in ('loyer', 'regularisation'));
alter table public.echeances drop constraint echeances_bail_id_periode_debut_key;
alter table public.echeances add constraint echeances_bail_periode_nature_key unique (bail_id, periode_debut, nature);
alter table public.paiements add column origine text not null default 'encaissement' check (origine in ('encaissement', 'regularisation'));

-- La génération des loyers tient compte de la nature (même logique qu'au lot 4).
create or replace function private.generer_echeances_bail(p_bail uuid, p_jusqua date) returns integer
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

-- Les loyers pas encore commencés sont recalculés quand le loyer du bail change.
create function private.recalculer_loyers_a_venir(p_bail uuid, p_motif text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e record;
begin
  for e in select * from public.echeances where bail_id = p_bail and nature = 'loyer' and periode_debut > current_date loop
    if e.ecriture_id is not null then
      perform private.contrepasser_systeme(e.ecriture_id, current_date, p_motif);
    end if;
    delete from public.echeances where id = e.id;
  end loop;
  perform private.generer_echeances_bail(p_bail, current_date + 14);
end $$;

-- Révision : simulation ----------------------------------------------------------------
create function public.simuler_revision(p_bail uuid, p_trimestre integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b public.baux; v_dpe text; v_date date; v_trim integer; n public.indices; a public.indices; v_nouveau integer;
  refus constant text := 'possible';
begin
  select * into b from public.baux where id = p_bail;
  if b.id is null or not private.peut_lire(b.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if b.statut <> 'actif' then
    return jsonb_build_object('possible', false, 'code', 'bail_termine', 'message', 'Ce bail est terminé.');
  end if;
  if b.type not in ('vide', 'meuble', 'etudiant') then
    return jsonb_build_object('possible', false, 'code', 'type_bail', 'message',
      case when b.type = 'mobilite' then 'Le loyer d''un bail mobilité ne se révise pas en cours de bail.'
           else 'La révision par l''IRL concerne les baux d''habitation. Les autres indices (ILC, ILAT) arrivent prochainement.' end);
  end if;
  if not b.revision_clause then
    return jsonb_build_object('possible', false, 'code', 'sans_clause', 'message', 'Ce bail ne prévoit pas de révision annuelle du loyer.');
  end if;
  -- La date anniversaire à réviser : une année non demandée dans les douze mois est perdue.
  v_date := b.prochaine_revision;
  while (v_date + interval '1 year')::date <= current_date loop
    v_date := (v_date + interval '1 year')::date;
  end loop;
  if v_date > current_date then
    return jsonb_build_object('possible', false, 'code', 'trop_tot', 'date_revision', v_date, 'message',
      'La prochaine révision est possible à partir du ' || to_char(v_date, 'DD/MM/YYYY') || '.');
  end if;
  v_trim := coalesce(p_trimestre, b.irl_trimestre);
  if v_trim is null then
    return jsonb_build_object('possible', false, 'code', 'trimestre_manquant', 'date_revision', v_date, 'message',
      'Indiquez le trimestre de référence de l''IRL inscrit dans le bail.');
  end if;
  select * into n from public.indices where code = 'IRL' and zone = 'metropole' and trimestre = v_trim and publie_le <= v_date
   order by annee desc limit 1;
  select * into a from public.indices where code = 'IRL' and zone = 'metropole' and trimestre = v_trim and annee = n.annee - 1;
  if n.annee is null or a.annee is null then
    return jsonb_build_object('possible', false, 'code', 'indice_manquant', 'date_revision', v_date, 'trimestre', v_trim, 'message',
      'L''indice du ' || v_trim || case when v_trim = 1 then 'er' else 'e' end || ' trimestre nécessaire à cette révision n''est pas encore enregistré.');
  end if;
  v_nouveau := round(b.loyer_cents * n.valeur / a.valeur);
  -- DPE non renseigné : pas de gel (coalesce, sinon la réponse serait indéterminée).
  select coalesce(dpe_classe, '') into v_dpe from public.lots where id = b.lot_id;
  return jsonb_build_object(
    'possible', not (v_nouveau > b.loyer_cents and v_dpe in ('F', 'G')),
    'code', case when v_nouveau > b.loyer_cents and v_dpe in ('F', 'G') then 'gel_dpe' else 'ok' end,
    'message', case when v_nouveau > b.loyer_cents and v_dpe in ('F', 'G')
      then 'Loyer gelé : ce logement est classé ' || v_dpe || '. Le loyer d''un logement classé F ou G ne peut pas être augmenté.' end,
    'date_revision', v_date, 'trimestre', v_trim, 'annee_ancienne', a.annee, 'annee_nouvelle', n.annee,
    'indice_ancien', a.valeur, 'indice_nouveau', n.valeur,
    'ancien_loyer_cents', b.loyer_cents, 'nouveau_loyer_cents', v_nouveau);
end $$;

create function public.appliquer_revision(p_bail uuid, p_trimestre integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b public.baux; s jsonb; v_id uuid;
begin
  select * into b from public.baux where id = p_bail for update;
  if b.id is null or not private.peut_gerer(b.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  s := public.simuler_revision(p_bail, p_trimestre);
  if not (s ->> 'possible')::boolean then
    raise exception '%', s ->> 'message' using errcode = 'GF030';
  end if;
  insert into public.revisions (organisation_id, bail_id, date_revision, trimestre, annee_ancienne, annee_nouvelle,
                                indice_ancien, indice_nouveau, ancien_loyer_cents, nouveau_loyer_cents, created_by)
  values (b.organisation_id, b.id, (s ->> 'date_revision')::date, (s ->> 'trimestre')::integer, (s ->> 'annee_ancienne')::integer,
          (s ->> 'annee_nouvelle')::integer, (s ->> 'indice_ancien')::numeric, (s ->> 'indice_nouveau')::numeric,
          b.loyer_cents, (s ->> 'nouveau_loyer_cents')::integer, (select auth.uid()))
  returning id into v_id;
  update public.baux set loyer_cents = (s ->> 'nouveau_loyer_cents')::integer, irl_trimestre = (s ->> 'trimestre')::integer,
         prochaine_revision = ((s ->> 'date_revision')::date + interval '1 year')::date
   where id = p_bail;
  -- Pas de rétroactivité : seuls les loyers pas encore commencés prennent le nouveau montant.
  perform private.recalculer_loyers_a_venir(p_bail, 'Révision du loyer');
  return v_id;
end $$;

create function public.annuler_revision(p_revision uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.revisions;
begin
  select * into r from public.revisions where id = p_revision for update;
  if r.id is null or not private.peut_gerer(r.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if r.annulee_le is not null then
    raise exception 'Cette révision est déjà annulée.' using errcode = 'GF030';
  end if;
  if exists (select 1 from public.revisions where bail_id = r.bail_id and annulee_le is null and created_at > r.created_at) then
    raise exception 'Une révision plus récente existe : annulez-la d''abord.' using errcode = 'GF030';
  end if;
  update public.revisions set annulee_le = now() where id = p_revision;
  update public.baux set loyer_cents = r.ancien_loyer_cents, prochaine_revision = r.date_revision where id = r.bail_id;
  perform private.recalculer_loyers_a_venir(r.bail_id, 'Annulation de la révision du loyer');
end $$;

-- Baux dont la révision est à faire (y compris ceux qu'un gel bloquera : l'écran l'explique).
create view public.revisions_a_faire with (security_invoker = true) as
  select b.id as bail_id, b.organisation_id, b.lot_id, b.loyer_cents, b.prochaine_revision, b.irl_trimestre
    from public.baux b
   where b.statut = 'actif' and b.revision_clause and not b.est_demo
     and b.type in ('vide', 'meuble', 'etudiant') and b.prochaine_revision <= current_date;

-- Dépenses ----------------------------------------------------------------------------------
create type public.depense_categorie as enum (
  'entretien_recuperable', 'consommations_communes', 'teom', 'autre_recuperable',
  'gestion', 'assurance', 'travaux', 'taxe_fonciere', 'interets_emprunt', 'copropriete', 'autre_deductible', 'non_deductible');

create table public.depenses (
  id                     uuid primary key default gen_random_uuid(),
  organisation_id        uuid not null references public.organisations (id) on delete cascade,
  lot_id                 uuid references public.lots (id) on delete restrict,
  date_paiement          date not null,
  libelle                text not null check (length(trim(libelle)) between 1 and 200),
  fournisseur            text,
  montant_cents          integer not null check (montant_cents > 0),
  categorie              public.depense_categorie not null,
  -- Récupérable auprès du locataire : entre dans la régularisation des charges.
  recuperable            boolean generated always as
    (categorie in ('entretien_recuperable', 'consommations_communes', 'teom', 'autre_recuperable')) stored,
  ecriture_id            uuid references public.ecritures (id),
  annulee_le             timestamptz,
  annulation_ecriture_id uuid references public.ecritures (id),
  created_by             uuid default auth.uid(),
  created_at             timestamptz not null default now()
);
create index depenses_organisation_idx on public.depenses (organisation_id, date_paiement);
create trigger depenses_journal after insert or update or delete on public.depenses for each row execute function private.journaliser();

create function public.enregistrer_depense(p_org uuid, p_lot uuid, p_date date, p_libelle text, p_fournisseur text,
                                           p_montant_cents integer, p_categorie public.depense_categorie) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid; v_compte text;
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
  v_compte := case p_categorie
    when 'gestion' then '622' when 'autre_deductible' then '622' when 'assurance' then '616' when 'travaux' then '615'
    when 'taxe_fonciere' then '635' when 'interets_emprunt' then '661' when 'non_deductible' then '671' else '614' end;
  insert into public.comptes (organisation_id, numero, libelle, nature, est_systeme)
  values (p_org, '671', 'Charges non déductibles', 'charge', true) on conflict (organisation_id, numero) do nothing;
  insert into public.depenses (organisation_id, lot_id, date_paiement, libelle, fournisseur, montant_cents, categorie, created_by)
  values (p_org, p_lot, p_date, trim(p_libelle), nullif(trim(p_fournisseur), ''), p_montant_cents, p_categorie, (select auth.uid()))
  returning id into v_id;
  update public.depenses set ecriture_id = private.passer_ecriture(p_org, 'AC', p_date, trim(p_libelle),
    jsonb_build_array(jsonb_build_object('compte', v_compte, 'debit', p_montant_cents),
                      jsonb_build_object('compte', '512', 'credit', p_montant_cents)), 'depense', v_id) where id = v_id;
  return v_id;
end $$;

create function public.annuler_depense(p_depense uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.depenses;
begin
  select * into d from public.depenses where id = p_depense for update;
  if d.id is null or not private.peut_gerer(d.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if d.annulee_le is not null then
    raise exception 'Cette dépense est déjà annulée.' using errcode = 'GF031';
  end if;
  update public.depenses set annulee_le = now(),
         annulation_ecriture_id = private.contrepasser_systeme(d.ecriture_id, current_date, 'Annulation : ' || d.libelle)
   where id = p_depense;
end $$;

-- Régularisation des charges -------------------------------------------------------------------
create table public.regularisations (
  id                    uuid primary key default gen_random_uuid(),
  organisation_id       uuid not null references public.organisations (id) on delete cascade,
  bail_id               uuid not null references public.baux (id) on delete cascade,
  periode_debut         date not null,
  periode_fin           date not null,
  charges_reelles_cents integer not null,
  provisions_cents      integer not null,
  solde_cents           integer not null,   -- positif : complément dû par le locataire ; négatif : trop-perçu à lui rendre
  echeance_id           uuid references public.echeances (id) on delete set null,
  paiement_id           uuid references public.paiements (id) on delete set null,
  ecriture_id           uuid references public.ecritures (id),
  annulee_le            timestamptz,
  created_by            uuid default auth.uid(),
  created_at            timestamptz not null default now(),
  check (periode_fin >= periode_debut)
);
create trigger regularisations_journal after insert or update or delete on public.regularisations for each row execute function private.journaliser();

create function public.simuler_regularisation(p_bail uuid, p_debut date, p_fin date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b public.baux; v_charges bigint; v_provisions bigint; v_nb integer;
begin
  select * into b from public.baux where id = p_bail;
  if b.id is null or not private.peut_lire(b.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if p_debut is null or p_fin is null or p_fin < p_debut then
    raise exception 'La période de régularisation n''est pas valable.' using errcode = 'GF031';
  end if;
  if b.mode_charges = 'forfait' then
    raise exception 'Ce bail prévoit un forfait de charges : il ne se régularise pas.' using errcode = 'GF031';
  end if;
  if exists (select 1 from public.regularisations r where r.bail_id = p_bail and r.annulee_le is null
              and daterange(r.periode_debut, r.periode_fin, '[]') && daterange(p_debut, p_fin, '[]')) then
    raise exception 'Une régularisation couvre déjà tout ou partie de cette période.' using errcode = 'GF031';
  end if;
  select coalesce(sum(montant_cents), 0), count(*) into v_charges, v_nb from public.depenses
   where lot_id = b.lot_id and recuperable and annulee_le is null and date_paiement between p_debut and p_fin;
  select coalesce(sum(charges_cents), 0) into v_provisions from public.echeances
   where bail_id = p_bail and nature = 'loyer' and periode_debut between p_debut and p_fin;
  return jsonb_build_object('charges_reelles_cents', v_charges, 'provisions_cents', v_provisions,
                            'solde_cents', v_charges - v_provisions, 'depenses', v_nb);
end $$;

create function public.appliquer_regularisation(p_bail uuid, p_debut date, p_fin date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b public.baux; s jsonb; v_solde integer; v_id uuid; v_echeance uuid; v_paiement uuid; v_ecriture uuid;
  v_libelle text := 'Régularisation des charges du ' || to_char(p_debut, 'DD/MM/YYYY') || ' au ' || to_char(p_fin, 'DD/MM/YYYY');
begin
  select * into b from public.baux where id = p_bail for update;
  if b.id is null or not private.peut_gerer(b.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  s := public.simuler_regularisation(p_bail, p_debut, p_fin);
  v_solde := (s ->> 'solde_cents')::integer;
  insert into public.regularisations (organisation_id, bail_id, periode_debut, periode_fin, charges_reelles_cents, provisions_cents, solde_cents, created_by)
  values (b.organisation_id, b.id, p_debut, p_fin, (s ->> 'charges_reelles_cents')::integer, (s ->> 'provisions_cents')::integer, v_solde, (select auth.uid()))
  returning id into v_id;
  if v_solde > 0 then
    -- Complément : une échéance de régularisation, due aujourd'hui.
    v_ecriture := private.passer_ecriture(b.organisation_id, 'VT', current_date, v_libelle, jsonb_build_array(
      jsonb_build_object('compte', '411', 'debit', v_solde, 'tiers_type', 'locataire', 'tiers_id', b.id),
      jsonb_build_object('compte', '708', 'credit', v_solde)), 'regularisation', v_id);
    insert into public.echeances (organisation_id, bail_id, periode_debut, periode_fin, date_echeance, loyer_cents, charges_cents, nature, ecriture_id)
    values (b.organisation_id, b.id, current_date, current_date, current_date, 0, v_solde, 'regularisation', v_ecriture)
    returning id into v_echeance;
  elsif v_solde < 0 then
    -- Trop-perçu : crédité au locataire, il vient en déduction de ses prochains loyers.
    v_ecriture := private.passer_ecriture(b.organisation_id, 'OD', current_date, v_libelle, jsonb_build_array(
      jsonb_build_object('compte', '708', 'debit', -v_solde),
      jsonb_build_object('compte', '411', 'credit', -v_solde, 'tiers_type', 'locataire', 'tiers_id', b.id)), 'regularisation', v_id);
    insert into public.paiements (organisation_id, bail_id, date_paiement, montant_cents, mode, payeur, note, origine, ecriture_id, created_by)
    values (b.organisation_id, b.id, current_date, -v_solde, 'autre', 'autre', 'Trop-perçu de charges', 'regularisation', v_ecriture, (select auth.uid()))
    returning id into v_paiement;
  end if;
  update public.regularisations set echeance_id = v_echeance, paiement_id = v_paiement, ecriture_id = v_ecriture where id = v_id;
  return v_id;
end $$;

create function public.annuler_regularisation(p_regularisation uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.regularisations;
begin
  select * into r from public.regularisations where id = p_regularisation for update;
  if r.id is null or not private.peut_gerer(r.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if r.annulee_le is not null then
    raise exception 'Cette régularisation est déjà annulée.' using errcode = 'GF031';
  end if;
  if r.ecriture_id is not null then
    perform private.contrepasser_systeme(r.ecriture_id, current_date, 'Annulation de la régularisation des charges');
  end if;
  delete from public.echeances where id = r.echeance_id;
  update public.paiements set annule_le = now(), annulation_motif = 'Régularisation annulée' where id = r.paiement_id;
  update public.regularisations set annulee_le = now() where id = p_regularisation;
end $$;

-- L'état des échéances porte désormais leur nature (colonne ajoutée en fin de vue).
drop view public.echeances_etat cascade;
create view public.echeances_etat with (security_invoker = true) as
  with recu as (
    select bail_id, sum(montant_cents)::bigint as total from public.paiements where annule_le is null group by bail_id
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
create or replace function public.quittance_possible(p_echeance uuid) returns boolean
language sql stable security invoker set search_path = '' as $$
  select coalesce((select statut = 'paye' and nature = 'loyer' from public.echeances_etat where id = p_echeance), false)
$$;

-- =============================================================================
-- Règles d'accès (RLS)
-- =============================================================================
alter table public.indices         enable row level security;
alter table public.revisions       enable row level security;
alter table public.depenses        enable row level security;
alter table public.regularisations enable row level security;

revoke all on public.indices, public.revisions, public.depenses, public.regularisations,
              public.revisions_a_faire, public.echeances_etat from anon, authenticated;
grant select on public.indices to anon, authenticated;
grant select on public.revisions, public.depenses, public.regularisations, public.revisions_a_faire, public.echeances_etat to authenticated;
grant all on public.indices, public.revisions, public.depenses, public.regularisations,
             public.revisions_a_faire, public.echeances_etat to service_role;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;

create policy indices_lecture on public.indices for select using (true);
create policy revisions_lecture on public.revisions for select to authenticated using (private.peut_lire(organisation_id));
create policy depenses_lecture on public.depenses for select to authenticated using (private.peut_lire(organisation_id));
create policy regularisations_lecture on public.regularisations for select to authenticated using (private.peut_lire(organisation_id));
