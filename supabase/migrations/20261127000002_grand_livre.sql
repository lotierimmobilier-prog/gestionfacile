-- =============================================================================
-- Lot 2 — grand livre en partie double.
-- -----------------------------------------------------------------------------
-- Principes :
--   * chaque événement métier (avis d'échéance, encaissement, facture,
--     honoraires, reversement…) écrit une écriture équilibrée ;
--   * les soldes ne sont jamais stockés : ce sont des vues sur les écritures
--     validées ;
--   * une écriture validée ne se modifie plus et ne se supprime plus : on la
--     contrepasse ;
--   * une période clôturée n'accepte plus aucune écriture.
-- En édition Particulier, ces tables servent aux rapports et restent cachées.
-- Codes d'erreur : GF010 déséquilibre, GF011 écriture validée intouchable,
-- GF012 lettrage impossible, GF013 contrepassation impossible, GF014 période.
-- =============================================================================

create type public.compte_nature as enum ('tiers', 'tresorerie', 'produit', 'charge', 'bilan');
create type public.ecriture_statut as enum ('brouillon', 'validee');
create type public.periode_statut as enum ('ouverte', 'cloturee');
create type public.tiers_type as enum ('locataire', 'proprietaire', 'fournisseur');

create table public.comptes (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  numero          text not null check (numero ~ '^[0-9]{3,10}$'),
  libelle         text not null,
  nature          public.compte_nature not null,
  -- Comptes posés à la création du compte : non supprimables.
  est_systeme     boolean not null default false,
  created_at      timestamptz not null default now(),
  unique (organisation_id, numero)
);

create table public.journaux (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  code            text not null check (code ~ '^[A-Z0-9]{2,6}$'),
  libelle         text not null,
  unique (organisation_id, code)
);

create table public.periodes (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  debut           date not null,
  fin             date not null,
  statut          public.periode_statut not null default 'ouverte',
  cloturee_le     timestamptz,
  check (fin >= debut)
);
create index periodes_organisation_idx on public.periodes (organisation_id, debut);

create table public.ecritures (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  journal_id      uuid not null references public.journaux (id),
  date_ecriture   date not null,
  libelle         text not null check (length(trim(libelle)) > 0),
  piece           text,
  statut          public.ecriture_statut not null default 'brouillon',
  -- Numéro d'ordre attribué à la validation, sans trou, par organisation.
  numero          bigint,
  validee_le      timestamptz,
  -- Événement métier à l'origine de l'écriture (avis d'échéance, paiement…).
  origine_type    text,
  origine_id      uuid,
  contrepasse_de  uuid unique references public.ecritures (id),
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now(),
  unique (organisation_id, numero)
);
create index ecritures_organisation_idx on public.ecritures (organisation_id, date_ecriture);
create index ecritures_origine_idx on public.ecritures (origine_type, origine_id);

create table public.ecriture_lignes (
  id              uuid primary key default gen_random_uuid(),
  ecriture_id     uuid not null references public.ecritures (id) on delete cascade,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  compte_id       uuid not null references public.comptes (id),
  libelle         text,
  debit_cents     integer not null default 0 check (debit_cents >= 0),
  credit_cents    integer not null default 0 check (credit_cents >= 0),
  -- Compte auxiliaire : le locataire, le propriétaire ou le fournisseur concerné.
  tiers_type      public.tiers_type,
  tiers_id        uuid,
  lettrage        text,
  lettre_le       timestamptz,
  -- Une ligne porte un montant, au débit ou au crédit, jamais les deux.
  check ((debit_cents > 0) <> (credit_cents > 0)),
  check ((tiers_type is null) = (tiers_id is null))
);
create index ecriture_lignes_ecriture_idx on public.ecriture_lignes (ecriture_id);
create index ecriture_lignes_compte_idx on public.ecriture_lignes (organisation_id, compte_id);
create index ecriture_lignes_tiers_idx on public.ecriture_lignes (organisation_id, tiers_type, tiers_id);

-- Plan de comptes, journaux et exercice posés à la création du compte --------------
create function private.initialiser_comptabilite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.comptes (organisation_id, numero, libelle, nature, est_systeme) values
    (new.id, '165',   'Dépôts de garantie reçus',            'bilan',      true),
    (new.id, '401',   'Fournisseurs',                        'tiers',      true),
    (new.id, '411',   'Locataires',                          'tiers',      true),
    (new.id, '44571', 'TVA collectée',                       'bilan',      true),
    (new.id, '467',   'Comptes d''attente',                  'bilan',      true),
    (new.id, '512',   'Banque',                              'tresorerie', true),
    (new.id, '530',   'Caisse',                              'tresorerie', true),
    (new.id, '614',   'Charges locatives et de copropriété', 'charge',     true),
    (new.id, '615',   'Entretien et réparations',            'charge',     true),
    (new.id, '616',   'Primes d''assurance',                 'charge',     true),
    (new.id, '622',   'Frais de gestion',                    'charge',     true),
    (new.id, '635',   'Impôts et taxes',                     'charge',     true),
    (new.id, '661',   'Intérêts d''emprunt',                 'charge',     true),
    (new.id, '706',   'Loyers',                              'produit',    true),
    (new.id, '708',   'Provisions et charges récupérées',    'produit',    true),
    (new.id, '758',   'Recettes diverses',                   'produit',    true);
  if new.type = 'agence' then
    -- Gérance pour compte de tiers : fonds mandants séparés des fonds de l'agence.
    insert into public.comptes (organisation_id, numero, libelle, nature, est_systeme) values
      (new.id, '404',  'Propriétaires mandants',             'tiers',      true),
      (new.id, '5121', 'Banque — fonds mandants',            'tresorerie', true),
      (new.id, '7061', 'Honoraires de gestion',              'produit',    true);
  end if;
  insert into public.journaux (organisation_id, code, libelle) values
    (new.id, 'VT', 'Loyers et quittancement'),
    (new.id, 'BQ', 'Banque'),
    (new.id, 'AC', 'Dépenses et factures'),
    (new.id, 'OD', 'Opérations diverses'),
    (new.id, 'AN', 'À-nouveaux');
  insert into public.periodes (organisation_id, debut, fin)
  values (new.id, date_trunc('year', current_date)::date, (date_trunc('year', current_date) + interval '1 year - 1 day')::date);
  return new;
end $$;
create trigger organisations_comptabilite after insert on public.organisations
  for each row execute function private.initialiser_comptabilite();

-- Périodes ---------------------------------------------------------------------------
create function private.periode_fermee(p_org uuid, p_date date) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.periodes
                  where organisation_id = p_org and statut = 'cloturee' and p_date between debut and fin)
$$;

create function private.verifier_periode() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.periodes p
              where p.organisation_id = new.organisation_id and p.id <> new.id
                and daterange(p.debut, p.fin, '[]') && daterange(new.debut, new.fin, '[]')) then
    raise exception 'Cette période en chevauche une autre.' using errcode = 'GF014';
  end if;
  return new;
end $$;
create trigger periodes_chevauchement before insert or update of debut, fin on public.periodes
  for each row execute function private.verifier_periode();

create function public.cloturer_periode(p_periode uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v public.periodes;
begin
  select * into v from public.periodes where id = p_periode for update;
  if v.id is null or not private.peut_comptabiliser(v.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if exists (select 1 from public.ecritures
              where organisation_id = v.organisation_id and statut = 'brouillon'
                and date_ecriture between v.debut and v.fin) then
    raise exception 'Des écritures en brouillon restent dans cette période : validez-les ou supprimez-les avant de clôturer.'
      using errcode = 'GF014';
  end if;
  update public.periodes set statut = 'cloturee', cloturee_le = now() where id = p_periode;
end $$;

-- Écritures : garde-fous ----------------------------------------------------------------
create function private.garder_ecriture() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_debit bigint; v_credit bigint; v_nb integer;
begin
  if tg_op = 'DELETE' then
    if old.statut = 'validee' and exists (select 1 from public.organisations where id = old.organisation_id) then
      raise exception 'Une écriture validée ne se supprime pas : contrepassez-la.' using errcode = 'GF011';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.statut = 'validee' then
    raise exception 'Une écriture validée ne se modifie pas : contrepassez-la.' using errcode = 'GF011';
  end if;
  if private.periode_fermee(new.organisation_id, new.date_ecriture) then
    raise exception 'La période du % est clôturée.', to_char(new.date_ecriture, 'DD/MM/YYYY') using errcode = 'GF014';
  end if;
  if tg_op = 'INSERT' then
    -- Toute écriture naît en brouillon : la validation passe par les contrôles ci-dessous.
    new.statut := 'brouillon'; new.numero := null; new.validee_le := null;
    return new;
  end if;
  if new.statut = 'validee' then
    select coalesce(sum(debit_cents), 0), coalesce(sum(credit_cents), 0), count(*)
      into v_debit, v_credit, v_nb from public.ecriture_lignes where ecriture_id = new.id;
    if v_nb < 2 then
      raise exception 'Une écriture comporte au moins deux lignes.' using errcode = 'GF010';
    end if;
    if v_debit <> v_credit then
      raise exception 'Écriture déséquilibrée : débit % ≠ crédit % (en centimes).', v_debit, v_credit using errcode = 'GF010';
    end if;
    -- Numérotation continue : verrou par organisation le temps de la transaction.
    perform pg_advisory_xact_lock(hashtextextended(new.organisation_id::text, 42));
    select coalesce(max(numero), 0) + 1 into new.numero from public.ecritures where organisation_id = new.organisation_id;
    new.validee_le := now();
  end if;
  return new;
end $$;
create trigger ecritures_garde before insert or update or delete on public.ecritures
  for each row execute function private.garder_ecriture();

create function private.garder_ligne() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_ecriture public.ecritures;
begin
  select * into v_ecriture from public.ecritures where id = coalesce(new.ecriture_id, old.ecriture_id);
  if v_ecriture.id is null then
    return coalesce(new, old);  -- suppression en cascade de l'écriture ou de l'organisation
  end if;
  if v_ecriture.statut = 'validee' then
    -- Seul le lettrage évolue sur une ligne validée.
    if tg_op = 'UPDATE'
       and (to_jsonb(new) - 'lettrage' - 'lettre_le') = (to_jsonb(old) - 'lettrage' - 'lettre_le') then
      return new;
    end if;
    raise exception 'Les lignes d''une écriture validée ne se modifient pas : contrepassez l''écriture.' using errcode = 'GF011';
  end if;
  if tg_op <> 'DELETE' then
    new.organisation_id := v_ecriture.organisation_id;
    if not exists (select 1 from public.comptes where id = new.compte_id and organisation_id = v_ecriture.organisation_id) then
      raise exception 'Compte inconnu pour cette organisation.' using errcode = 'GF010';
    end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger ecriture_lignes_garde before insert or update or delete on public.ecriture_lignes
  for each row execute function private.garder_ligne();

-- Écritures : fonctions métier -------------------------------------------------------------
-- p_lignes : [{ "compte": "411", "debit": 65000, "credit": 0, "libelle": "…",
--               "tiers_type": "locataire", "tiers_id": "…" }, …]  (montants en centimes)
create function public.creer_ecriture(
  p_org uuid, p_journal text, p_date date, p_libelle text, p_lignes jsonb,
  p_piece text default null, p_origine_type text default null, p_origine_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid; v_journal uuid; l jsonb; v_compte uuid;
begin
  if not private.peut_comptabiliser(p_org) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  select id into v_journal from public.journaux where organisation_id = p_org and code = p_journal;
  if v_journal is null then
    raise exception 'Journal % inconnu.', p_journal using errcode = 'GF010';
  end if;
  insert into public.ecritures (organisation_id, journal_id, date_ecriture, libelle, piece, origine_type, origine_id, created_by)
  values (p_org, v_journal, p_date, p_libelle, p_piece, p_origine_type, p_origine_id, (select auth.uid()))
  returning id into v_id;
  for l in select * from jsonb_array_elements(p_lignes) loop
    select id into v_compte from public.comptes where organisation_id = p_org and numero = l ->> 'compte';
    if v_compte is null then
      raise exception 'Compte % inconnu.', l ->> 'compte' using errcode = 'GF010';
    end if;
    insert into public.ecriture_lignes (ecriture_id, organisation_id, compte_id, libelle, debit_cents, credit_cents, tiers_type, tiers_id)
    values (v_id, p_org, v_compte, l ->> 'libelle',
            coalesce((l ->> 'debit')::integer, 0), coalesce((l ->> 'credit')::integer, 0),
            (l ->> 'tiers_type')::public.tiers_type, (l ->> 'tiers_id')::uuid);
  end loop;
  return v_id;
end $$;

create function public.valider_ecriture(p_ecriture uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
begin
  select organisation_id into v_org from public.ecritures where id = p_ecriture for update;
  if v_org is null or not private.peut_comptabiliser(v_org) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  update public.ecritures set statut = 'validee' where id = p_ecriture and statut = 'brouillon';
end $$;

-- Contrepassation : écriture miroir, validée d'emblée, liée à l'origine.
create function public.contrepasser(p_ecriture uuid, p_date date, p_libelle text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v public.ecritures; v_id uuid;
begin
  select * into v from public.ecritures where id = p_ecriture for update;
  if v.id is null or not private.peut_comptabiliser(v.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if v.statut <> 'validee' then
    raise exception 'Seule une écriture validée se contrepasse ; un brouillon se supprime.' using errcode = 'GF013';
  end if;
  if v.contrepasse_de is not null or exists (select 1 from public.ecritures where contrepasse_de = v.id) then
    raise exception 'Cette écriture est déjà contrepassée.' using errcode = 'GF013';
  end if;
  insert into public.ecritures (organisation_id, journal_id, date_ecriture, libelle, piece, origine_type, origine_id, contrepasse_de, created_by)
  values (v.organisation_id, v.journal_id, p_date, p_libelle, v.piece, v.origine_type, v.origine_id, v.id, (select auth.uid()))
  returning id into v_id;
  insert into public.ecriture_lignes (ecriture_id, organisation_id, compte_id, libelle, debit_cents, credit_cents, tiers_type, tiers_id)
  select v_id, organisation_id, compte_id, libelle, credit_cents, debit_cents, tiers_type, tiers_id
    from public.ecriture_lignes where ecriture_id = v.id;
  update public.ecritures set statut = 'validee' where id = v_id;
  return v_id;
end $$;

-- Lettrage : rapproche des lignes validées d'un même compte et d'un même tiers
-- dont les débits égalent les crédits (un avis d'échéance et ses règlements).
create function public.lettrer(p_lignes uuid[]) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid; v_nb integer; v_comptes integer; v_tiers integer; v_solde bigint; v_deja integer; v_brouillons integer; v_code text;
begin
  select min(l.organisation_id::text)::uuid, count(*), count(distinct l.compte_id),
         count(distinct coalesce(l.tiers_id::text, '')), sum(l.debit_cents) - sum(l.credit_cents),
         count(l.lettrage), count(*) filter (where e.statut <> 'validee')
    into v_org, v_nb, v_comptes, v_tiers, v_solde, v_deja, v_brouillons
    from public.ecriture_lignes l join public.ecritures e on e.id = l.ecriture_id
   where l.id = any (p_lignes);
  if v_org is null or not private.peut_comptabiliser(v_org) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if v_nb <> cardinality(p_lignes) or v_nb < 2 or v_comptes <> 1 or v_tiers <> 1 or v_brouillons > 0 then
    raise exception 'Le lettrage porte sur au moins deux lignes validées d''un même compte et d''un même tiers.' using errcode = 'GF012';
  end if;
  if v_deja > 0 then
    raise exception 'Une de ces lignes est déjà lettrée.' using errcode = 'GF012';
  end if;
  if v_solde <> 0 then
    raise exception 'Lettrage déséquilibré : il reste % centime(s).', v_solde using errcode = 'GF012';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_org::text, 43));
  select 'L' || lpad((coalesce(max(substr(lettrage, 2)::bigint), 0) + 1)::text, 6, '0') into v_code
    from public.ecriture_lignes where organisation_id = v_org and lettrage is not null;
  update public.ecriture_lignes set lettrage = v_code, lettre_le = now() where id = any (p_lignes);
  return v_code;
end $$;

-- Soldes : toujours calculés, jamais stockés ---------------------------------------------------
create view public.soldes_comptes with (security_invoker = true) as
  select c.organisation_id, c.id as compte_id, c.numero, c.libelle, c.nature,
         coalesce(sum(l.debit_cents)  filter (where e.statut = 'validee'), 0)::bigint as debit_cents,
         coalesce(sum(l.credit_cents) filter (where e.statut = 'validee'), 0)::bigint as credit_cents,
         coalesce(sum(l.debit_cents - l.credit_cents) filter (where e.statut = 'validee'), 0)::bigint as solde_cents
    from public.comptes c
    left join public.ecriture_lignes l on l.compte_id = c.id
    left join public.ecritures e on e.id = l.ecriture_id
   group by c.id;

-- Solde positif = le tiers nous doit (locataire débiteur) ; négatif = nous lui devons.
create view public.soldes_tiers with (security_invoker = true) as
  select l.organisation_id, l.tiers_type, l.tiers_id, l.compte_id,
         sum(l.debit_cents - l.credit_cents)::bigint as solde_cents
    from public.ecriture_lignes l
    join public.ecritures e on e.id = l.ecriture_id and e.statut = 'validee'
   where l.tiers_id is not null
   group by l.organisation_id, l.tiers_type, l.tiers_id, l.compte_id;

-- =============================================================================
-- Règles d'accès (RLS)
-- =============================================================================
alter table public.comptes         enable row level security;
alter table public.journaux        enable row level security;
alter table public.periodes        enable row level security;
alter table public.ecritures       enable row level security;
alter table public.ecriture_lignes enable row level security;

revoke all on public.comptes, public.journaux, public.periodes, public.ecritures, public.ecriture_lignes,
              public.soldes_comptes, public.soldes_tiers from anon, authenticated;
grant select, insert, update, delete on public.comptes, public.journaux to authenticated;
grant select, insert on public.periodes to authenticated;
grant select, insert, update, delete on public.ecritures, public.ecriture_lignes to authenticated;
grant select on public.soldes_comptes, public.soldes_tiers to authenticated;
grant all on public.comptes, public.journaux, public.periodes, public.ecritures, public.ecriture_lignes,
             public.soldes_comptes, public.soldes_tiers to service_role;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;

create policy comptes_lecture on public.comptes for select to authenticated using (private.peut_lire(organisation_id));
create policy comptes_creation on public.comptes for insert to authenticated
  with check (private.peut_comptabiliser(organisation_id) and not est_systeme);
create policy comptes_modification on public.comptes for update to authenticated
  using (private.peut_comptabiliser(organisation_id) and not est_systeme)
  with check (private.peut_comptabiliser(organisation_id) and not est_systeme);
create policy comptes_suppression on public.comptes for delete to authenticated
  using (private.peut_comptabiliser(organisation_id) and not est_systeme);

create policy journaux_lecture on public.journaux for select to authenticated using (private.peut_lire(organisation_id));
create policy journaux_creation on public.journaux for insert to authenticated with check (private.peut_comptabiliser(organisation_id));
create policy journaux_modification on public.journaux for update to authenticated
  using (private.peut_comptabiliser(organisation_id)) with check (private.peut_comptabiliser(organisation_id));
create policy journaux_suppression on public.journaux for delete to authenticated using (private.peut_comptabiliser(organisation_id));

-- Une période s'ouvre depuis l'interface ; elle se clôture par la fonction et ne se rouvre pas.
create policy periodes_lecture on public.periodes for select to authenticated using (private.peut_lire(organisation_id));
create policy periodes_creation on public.periodes for insert to authenticated
  with check (private.peut_comptabiliser(organisation_id) and statut = 'ouverte');

create policy ecritures_lecture on public.ecritures for select to authenticated using (private.peut_lire(organisation_id));
create policy ecritures_creation on public.ecritures for insert to authenticated with check (private.peut_comptabiliser(organisation_id));
create policy ecritures_modification on public.ecritures for update to authenticated
  using (private.peut_comptabiliser(organisation_id)) with check (private.peut_comptabiliser(organisation_id));
create policy ecritures_suppression on public.ecritures for delete to authenticated using (private.peut_comptabiliser(organisation_id));

create policy lignes_lecture on public.ecriture_lignes for select to authenticated using (private.peut_lire(organisation_id));
create policy lignes_creation on public.ecriture_lignes for insert to authenticated with check (private.peut_comptabiliser(organisation_id));
create policy lignes_modification on public.ecriture_lignes for update to authenticated
  using (private.peut_comptabiliser(organisation_id)) with check (private.peut_comptabiliser(organisation_id));
create policy lignes_suppression on public.ecriture_lignes for delete to authenticated using (private.peut_comptabiliser(organisation_id));
