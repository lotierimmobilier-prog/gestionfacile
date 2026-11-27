-- =============================================================================
-- Lot 1 — socle : profils, organisations, membres et rôles, offres et
-- fonctionnalités, limite de lots, journal d'audit.
-- -----------------------------------------------------------------------------
-- Conventions valables pour toutes les migrations (les mêmes que Constatio) :
--   * noms en français, snake_case ; montants en centimes (integer) ; dates en
--     « date » ; horodatages en timestamptz ;
--   * toute donnée appartient à une « organisation » (le compte : particulier,
--     SCI ou agence). Les droits passent par l'appartenance à l'organisation ;
--   * les fonctions d'aide aux règles RLS vivent dans le schéma « private »,
--     qui n'est pas exposé par l'API ;
--   * les erreurs métier que l'interface doit reconnaître portent un code
--     SQLSTATE « GFxxx » (GF001 = limite de lots de l'offre atteinte).
-- =============================================================================

create schema if not exists private;

create type public.organisation_type as enum ('particulier', 'sci', 'agence');
-- Rôles de gestion (proprietaire … lecteur) et rôles des espaces en ligne
-- (mandant = propriétaire client d'une agence, locataire). Les rôles des
-- espaces en ligne n'ouvrent aucune table de gestion.
create type public.membre_role as enum
  ('proprietaire', 'gestionnaire', 'comptable', 'assistant', 'lecteur', 'mandant', 'locataire');
create type public.edition as enum ('particulier', 'pro');
create type public.abonnement_statut as enum ('actif', 'essai', 'suspendu', 'resilie');
create type public.lot_statut as enum ('vacant', 'loue', 'vendu', 'perdu');

-- Personnes et comptes ---------------------------------------------------------
create table public.profils (
  id         uuid primary key references auth.users (id) on delete cascade,
  prenom     text not null default '',
  nom        text not null default '',
  telephone  text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.organisations (
  id                 uuid primary key default gen_random_uuid(),
  type               public.organisation_type not null default 'particulier',
  nom                text not null check (length(trim(nom)) between 1 and 120),
  siret              text,
  adresse            text,
  code_postal        text,
  ville              text,
  -- Agences : carte professionnelle « Gestion immobilière » (loi Hoguet).
  carte_pro_numero   text,
  -- Nombre de logements annoncé à l'accueil (sert à proposer la bonne offre).
  lots_annonces      integer check (lots_annonces >= 0),
  -- Comptes rattachés dans les autres produits (liaison de compte, lot 14).
  signabail_compte_id text unique,
  constatio_organisation_id text unique,
  -- Jeu de données de recette (préfixe « ZZREC ») : aucun envoi ni paiement réel.
  est_test           boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table public.organisation_membres (
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  role            public.membre_role not null default 'lecteur',
  created_at      timestamptz not null default now(),
  primary key (organisation_id, user_id)
);
create index organisation_membres_user_idx on public.organisation_membres (user_id);

-- Offres et fonctionnalités ------------------------------------------------------
-- Les prix ne sont jamais décidés dans le code : ils se lisent ici. Un prix
-- NULL signifie « tarif pas encore fixé ».
create table public.plans (
  code               text primary key,
  nom                text not null,
  edition            public.edition not null,
  lots_max           integer check (lots_max > 0),          -- NULL = sans limite
  prix_mensuel_cents integer check (prix_mensuel_cents >= 0),
  essai_jours        integer not null default 0,
  ordre              integer not null default 0
);
create table public.fonctionnalites (
  code    text primary key,
  libelle text not null
);
create table public.plan_fonctionnalites (
  plan_code           text not null references public.plans (code) on delete cascade,
  fonctionnalite_code text not null references public.fonctionnalites (code) on delete cascade,
  primary key (plan_code, fonctionnalite_code)
);
create table public.abonnements (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  plan_code       text not null references public.plans (code),
  statut          public.abonnement_statut not null default 'actif',
  essai_fin       date,
  updated_at      timestamptz not null default now()
);
-- Identifiants du prestataire de paiement : jamais lisibles depuis le navigateur.
create table public.organisation_facturation (
  organisation_id        uuid primary key references public.organisations (id) on delete cascade,
  stripe_customer_id     text unique,
  stripe_subscription_id text unique,
  updated_at             timestamptz not null default now()
);

insert into public.plans (code, nom, edition, lots_max, prix_mensuel_cents, essai_jours, ordre) values
  ('gratuit', 'Gratuit',    'particulier', 2,    0,    0,  1),
  ('plus',    'Plus',       'particulier', null, null, 30, 2),
  ('pro',     'Pro Agence', 'pro',         null, null, 30, 3);

insert into public.fonctionnalites (code, libelle) values
  ('envois_automatiques',    'Envoi automatique des avis d''échéance, quittances et relances'),
  ('espace_locataire',       'Espace en ligne du locataire'),
  ('modeles_personnalises',  'Modèles de courriers personnalisés, logo et signature'),
  ('export_comptable',       'Export comptable'),
  ('multi_bailleurs',        'Plusieurs bailleurs, SCI et indivision'),
  ('signature_electronique', 'Signature électronique'),
  ('synchro_bancaire',       'Synchronisation bancaire'),
  ('comptabilite_visible',   'Journaux, grand livre et balance'),
  ('mandats',                'Mandats de gestion'),
  ('quittancement_masse',    'Quittancement et révisions en masse'),
  ('honoraires',             'Honoraires de gestion'),
  ('crg',                    'Comptes rendus de gestion et reversements'),
  ('sepa',                   'Prélèvements et virements SEPA, import CAMT'),
  ('fournisseurs_pro',       'Pile de factures fournisseurs et ordres de paiement'),
  ('assurances_pour_compte', 'Assurances pour compte (GLI, PNO)'),
  ('repartition_immeuble',   'Répartition des charges d''immeuble'),
  ('contentieux',            'Suivi du contentieux'),
  ('multi_utilisateurs',     'Équipe et rôles'),
  ('extranet_proprietaire',  'Espace en ligne du propriétaire');

insert into public.plan_fonctionnalites (plan_code, fonctionnalite_code)
select 'plus', code from public.fonctionnalites
 where code in ('envois_automatiques', 'espace_locataire', 'modeles_personnalises', 'export_comptable',
                'multi_bailleurs', 'signature_electronique', 'synchro_bancaire')
union all
select 'pro', code from public.fonctionnalites;

-- Lots (version minimale : la fiche complète arrive au lot 3) ---------------------
create table public.lots (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  designation     text not null check (length(trim(designation)) between 1 and 120),
  adresse         text,
  code_postal     text,
  ville           text,
  statut          public.lot_statut not null default 'vacant',
  -- Données d'exemple chargées à l'accueil : hors limite, supprimables d'un clic.
  est_demo        boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index lots_organisation_idx on public.lots (organisation_id);

-- Journal d'audit : écrit par les déclencheurs, jamais par le navigateur ----------
create table public.journal_audit (
  id              bigint generated always as identity primary key,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  user_id         uuid,
  action          text not null check (action in ('creation', 'modification', 'suppression')),
  entite          text not null,
  entite_id       uuid,
  details         jsonb not null default '{}',
  created_at      timestamptz not null default now()
);
create index journal_audit_organisation_idx on public.journal_audit (organisation_id, created_at desc);

-- Outils communs --------------------------------------------------------------------
create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profils_touch       before update on public.profils       for each row execute function private.touch_updated_at();
create trigger organisations_touch before update on public.organisations for each row execute function private.touch_updated_at();
create trigger abonnements_touch   before update on public.abonnements   for each row execute function private.touch_updated_at();
create trigger lots_touch          before update on public.lots          for each row execute function private.touch_updated_at();

-- Appartenance et rôles. SECURITY DEFINER : les règles RLS interrogent
-- organisation_membres sans se rappeler elles-mêmes (récursion).
create function private.role_dans(p_org uuid) returns public.membre_role
language sql stable security definer set search_path = '' as $$
  select m.role from public.organisation_membres m
   where m.organisation_id = p_org and m.user_id = (select auth.uid())
$$;
-- Lecture des données de gestion : tous les rôles de gestion.
create function private.peut_lire(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.role_dans(p_org) in ('proprietaire', 'gestionnaire', 'comptable', 'assistant', 'lecteur'), false)
$$;
-- Écriture des données de gestion courante.
create function private.peut_gerer(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.role_dans(p_org) in ('proprietaire', 'gestionnaire', 'assistant'), false)
$$;
-- Écriture comptable.
create function private.peut_comptabiliser(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.role_dans(p_org) in ('proprietaire', 'gestionnaire', 'comptable'), false)
$$;
-- Administration du compte (équipe, réglages, journal d'audit).
create function private.est_proprietaire(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(private.role_dans(p_org) = 'proprietaire', false)
$$;

-- Inscription : un profil. L'organisation est créée à l'accueil, une fois que la
-- personne a dit si elle est particulier, SCI ou agence.
create function private.nouvel_utilisateur() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profils (id, prenom, nom)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'prenom', ''), coalesce(new.raw_user_meta_data ->> 'nom', ''));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.nouvel_utilisateur();

-- Création du compte à l'accueil.
create function public.creer_organisation(p_nom text, p_type public.organisation_type, p_lots_annonces integer default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_org  uuid;
  v_plan public.plans;
begin
  if v_user is null then
    raise exception 'Connectez-vous pour créer un compte.' using errcode = '42501';
  end if;
  select * into v_plan from public.plans where code = case when p_type = 'agence' then 'pro' else 'gratuit' end;
  -- Une personne ne possède qu'un compte gratuit : sinon la limite de lots se
  -- contournerait en multipliant les comptes.
  if v_plan.code = 'gratuit' and exists (
       select 1 from public.organisation_membres m
         join public.abonnements a on a.organisation_id = m.organisation_id
        where m.user_id = v_user and m.role = 'proprietaire' and a.plan_code = 'gratuit') then
    raise exception 'Vous avez déjà un compte gratuit.' using errcode = 'GF002';
  end if;

  insert into public.organisations (nom, type, lots_annonces) values (trim(p_nom), p_type, p_lots_annonces)
  returning id into v_org;
  insert into public.organisation_membres (organisation_id, user_id, role) values (v_org, v_user, 'proprietaire');
  insert into public.abonnements (organisation_id, plan_code, statut, essai_fin)
  values (v_org, v_plan.code,
          case when v_plan.code = 'gratuit' then 'actif' else 'essai' end::public.abonnement_statut,
          case when v_plan.code = 'gratuit' then null else current_date + v_plan.essai_jours end);
  return v_org;
end $$;

-- Offre en vigueur et fonctionnalités ---------------------------------------------
create function public.a_fonctionnalite(p_org uuid, p_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.role_dans(p_org) is not null and exists (
    select 1 from public.abonnements a
      join public.plan_fonctionnalites pf on pf.plan_code = a.plan_code
     where a.organisation_id = p_org and pf.fonctionnalite_code = p_code
       and a.statut in ('actif', 'essai')
       and (a.statut <> 'essai' or a.essai_fin >= current_date))
$$;

-- Un lot compte dans la limite s'il est en gestion : ni vendu, ni perdu, ni exemple.
create function private.lots_comptes(p_org uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.lots
   where organisation_id = p_org and not est_demo and statut in ('vacant', 'loue')
$$;

create function public.quota_lots(p_org uuid) returns table (utilises integer, maximum integer)
language sql stable security definer set search_path = '' as $$
  select private.lots_comptes(p_org), p.lots_max
    from public.abonnements a join public.plans p on p.code = a.plan_code
   where a.organisation_id = p_org and private.peut_lire(p_org)
$$;

create function private.verifier_limite_lots() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_max integer;
begin
  -- Seule la fonction charger_exemple peut créer un lot d'exemple.
  if coalesce(current_setting('gestion.exemple', true), '') <> 'oui' then
    if tg_op = 'INSERT' then new.est_demo := false; else new.est_demo := old.est_demo; end if;
  end if;
  if new.est_demo or new.statut not in ('vacant', 'loue') then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.statut in ('vacant', 'loue') and not old.est_demo then
    return new;  -- le lot comptait déjà
  end if;
  -- Verrou sur l'abonnement : deux créations simultanées ne passent pas la limite.
  select p.lots_max into v_max
    from public.abonnements a join public.plans p on p.code = a.plan_code
   where a.organisation_id = new.organisation_id
     for update of a;
  if v_max is not null and private.lots_comptes(new.organisation_id) >= v_max then
    raise exception 'Votre offre comprend % lots. Passez à l''offre supérieure pour en ajouter.', v_max
      using errcode = 'GF001';
  end if;
  return new;
end $$;
create trigger lots_limite before insert or update of statut, est_demo on public.lots
  for each row execute function private.verifier_limite_lots();

-- Données d'exemple ------------------------------------------------------------------
create function public.charger_exemple(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.peut_gerer(p_org) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if exists (select 1 from public.lots where organisation_id = p_org and est_demo) then
    return;
  end if;
  perform set_config('gestion.exemple', 'oui', true);
  insert into public.lots (organisation_id, designation, adresse, code_postal, ville, statut, est_demo) values
    (p_org, 'Exemple — Appartement T2', '12 rue des Lilas', '69003', 'Lyon', 'loue', true),
    (p_org, 'Exemple — Studio meublé',  '4 place du Marché', '69100', 'Villeurbanne', 'vacant', true);
  perform set_config('gestion.exemple', '', true);
end $$;

create function public.supprimer_exemple(p_org uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.peut_gerer(p_org) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  delete from public.lots where organisation_id = p_org and est_demo;
end $$;

-- Équipe : il reste toujours un propriétaire -------------------------------------------
create function private.garder_un_proprietaire() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'proprietaire' and (tg_op = 'DELETE' or new.role <> 'proprietaire')
     -- Suppression en cascade de l'organisation entière : rien à protéger.
     and exists (select 1 from public.organisations where id = old.organisation_id)
     and not exists (select 1 from public.organisation_membres
                      where organisation_id = old.organisation_id and role = 'proprietaire' and user_id <> old.user_id) then
    raise exception 'Le dernier propriétaire du compte ne peut pas être retiré.' using errcode = 'GF003';
  end if;
  return coalesce(new, old);
end $$;
create trigger membres_un_proprietaire before update of role or delete on public.organisation_membres
  for each row execute function private.garder_un_proprietaire();

-- Journal d'audit ------------------------------------------------------------------------
create function private.journaliser() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_ligne jsonb := to_jsonb(coalesce(new, old));
begin
  if coalesce((v_ligne ->> 'est_demo')::boolean, false) then
    return null;  -- les données d'exemple ne sont pas tracées
  end if;
  -- L'organisation a pu disparaître (suppression en cascade) : rien à tracer.
  if not exists (select 1 from public.organisations where id = (v_ligne ->> 'organisation_id')::uuid) then
    return null;
  end if;
  insert into public.journal_audit (organisation_id, user_id, action, entite, entite_id, details)
  values ((v_ligne ->> 'organisation_id')::uuid, (select auth.uid()),
          case tg_op when 'INSERT' then 'creation' when 'UPDATE' then 'modification' else 'suppression' end,
          tg_table_name, nullif(v_ligne ->> 'id', '')::uuid,
          case tg_op when 'UPDATE' then jsonb_build_object('avant', to_jsonb(old), 'apres', to_jsonb(new)) else v_ligne end);
  return null;
end $$;
create trigger lots_journal after insert or update or delete on public.lots
  for each row execute function private.journaliser();
create trigger membres_journal after insert or update or delete on public.organisation_membres
  for each row execute function private.journaliser();
create trigger abonnements_journal after insert or update or delete on public.abonnements
  for each row execute function private.journaliser();

-- =============================================================================
-- Règles d'accès (RLS)
-- =============================================================================
alter table public.profils                  enable row level security;
alter table public.organisations            enable row level security;
alter table public.organisation_membres     enable row level security;
alter table public.plans                    enable row level security;
alter table public.fonctionnalites          enable row level security;
alter table public.plan_fonctionnalites     enable row level security;
alter table public.abonnements              enable row level security;
alter table public.organisation_facturation enable row level security;
alter table public.lots                     enable row level security;
alter table public.journal_audit            enable row level security;

-- Privilèges : le navigateur (anon, authenticated) ne reçoit que ce que les
-- règles ci-dessous encadrent ; le reste passe par les fonctions.
revoke all on all tables in schema public from anon, authenticated;
grant select on public.plans, public.fonctionnalites, public.plan_fonctionnalites to anon, authenticated;
grant select, update on public.profils to authenticated;
grant select, update on public.organisations to authenticated;
grant select, update, delete on public.organisation_membres to authenticated;
grant select on public.abonnements to authenticated;
grant select, insert, update, delete on public.lots to authenticated;
grant select on public.journal_audit to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke all on schema private from public, anon, authenticated;

create policy plans_lecture on public.plans for select using (true);
create policy fonctionnalites_lecture on public.fonctionnalites for select using (true);
create policy plan_fonctionnalites_lecture on public.plan_fonctionnalites for select using (true);

create policy profils_lecture on public.profils for select to authenticated
  using (id = (select auth.uid()) or exists (
    select 1 from public.organisation_membres m
     where m.user_id = profils.id and private.peut_lire(m.organisation_id)));
create policy profils_modification on public.profils for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy organisations_lecture on public.organisations for select to authenticated
  using (private.role_dans(id) is not null);
create policy organisations_modification on public.organisations for update to authenticated
  using (private.est_proprietaire(id)) with check (private.est_proprietaire(id));

-- Chacun voit sa propre appartenance ; l'équipe de gestion voit toute l'équipe.
create policy membres_lecture on public.organisation_membres for select to authenticated
  using (user_id = (select auth.uid()) or private.peut_lire(organisation_id));
create policy membres_modification on public.organisation_membres for update to authenticated
  using (private.est_proprietaire(organisation_id)) with check (private.est_proprietaire(organisation_id));
create policy membres_suppression on public.organisation_membres for delete to authenticated
  using (private.est_proprietaire(organisation_id));

create policy abonnements_lecture on public.abonnements for select to authenticated
  using (private.peut_lire(organisation_id));

create policy lots_lecture on public.lots for select to authenticated
  using (private.peut_lire(organisation_id));
create policy lots_creation on public.lots for insert to authenticated
  with check (private.peut_gerer(organisation_id));
create policy lots_modification on public.lots for update to authenticated
  using (private.peut_gerer(organisation_id)) with check (private.peut_gerer(organisation_id));
create policy lots_suppression on public.lots for delete to authenticated
  using (private.peut_gerer(organisation_id));

create policy journal_lecture on public.journal_audit for select to authenticated
  using (private.est_proprietaire(organisation_id));
