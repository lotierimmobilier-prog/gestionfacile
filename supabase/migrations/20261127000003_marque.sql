-- =============================================================================
-- Personnalisation de l'agence : couleur, logo, informations légales.
-- -----------------------------------------------------------------------------
-- Réservée à l'offre Pro (fonctionnalité « marque_personnalisee »). La marque
-- habille l'espace de l'agence et, dans les lots suivants, ses documents et les
-- espaces en ligne de ses propriétaires et locataires.
-- Le logo est une image matricielle (PNG, JPEG ou WebP) de 200 Ko au plus,
-- gardée en base64 : pas de SVG, qui peut porter du script.
-- GF004 = fonction non comprise dans l'offre.
-- =============================================================================

insert into public.fonctionnalites (code, libelle)
values ('marque_personnalisee', 'Couleur, logo et informations légales de l''agence');
insert into public.plan_fonctionnalites (plan_code, fonctionnalite_code) values ('pro', 'marque_personnalisee');

create table public.organisation_marque (
  organisation_id       uuid primary key references public.organisations (id) on delete cascade,
  -- Couleur d'accent, en hexadécimal. L'interface vérifie en plus son contraste sur blanc.
  couleur               text check (couleur ~ '^#[0-9a-f]{6}$'),
  logo_type             text check (logo_type in ('image/png', 'image/jpeg', 'image/webp')),
  logo_base64           text check (logo_base64 ~ '^[A-Za-z0-9+/]+={0,2}$' and length(logo_base64) <= 273068),  -- 200 Ko
  -- Informations légales, reprises en pied de page et sur les documents.
  raison_sociale        text,
  forme_juridique       text,
  capital_social        text,
  siret                 text check (siret ~ '^[0-9]{14}$'),
  rcs                   text,
  tva_intracom          text,
  adresse               text,
  code_postal           text,
  ville                 text,
  telephone             text,
  email_contact         text,
  -- Carte professionnelle et garanties de l'activité de gestion.
  carte_pro_numero      text,
  carte_pro_delivree_par text,
  garant_nom            text,
  garant_adresse        text,
  assureur_rcp          text,
  mediateur             text,
  mentions_libres       text check (length(mentions_libres) <= 2000),
  updated_at            timestamptz not null default now(),
  check ((logo_type is null) = (logo_base64 is null))
);

create trigger organisation_marque_touch before update on public.organisation_marque
  for each row execute function private.touch_updated_at();

-- L'offre doit comprendre la personnalisation au moment de l'écriture.
create function private.verifier_marque() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.abonnements a
      join public.plan_fonctionnalites pf on pf.plan_code = a.plan_code
     where a.organisation_id = new.organisation_id and pf.fonctionnalite_code = 'marque_personnalisee'
       and a.statut in ('actif', 'essai') and (a.statut <> 'essai' or a.essai_fin >= current_date)) then
    raise exception 'La personnalisation (couleur, logo, informations légales) fait partie de l''offre Pro Agence.'
      using errcode = 'GF004';
  end if;
  return new;
end $$;
create trigger organisation_marque_offre before insert or update on public.organisation_marque
  for each row execute function private.verifier_marque();

-- Journal d'audit : sans le contenu du logo, qui l'alourdirait inutilement.
create function private.journaliser_marque() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_ligne jsonb := to_jsonb(coalesce(new, old)) - 'logo_base64';
begin
  if not exists (select 1 from public.organisations where id = (v_ligne ->> 'organisation_id')::uuid) then
    return null;
  end if;
  insert into public.journal_audit (organisation_id, user_id, action, entite, entite_id, details)
  values ((v_ligne ->> 'organisation_id')::uuid, (select auth.uid()),
          case tg_op when 'INSERT' then 'creation' when 'UPDATE' then 'modification' else 'suppression' end,
          tg_table_name, (v_ligne ->> 'organisation_id')::uuid,
          v_ligne || jsonb_build_object('logo', (coalesce(new, old)).logo_base64 is not null));
  return null;
end $$;
create trigger organisation_marque_journal after insert or update or delete on public.organisation_marque
  for each row execute function private.journaliser_marque();

alter table public.organisation_marque enable row level security;
revoke all on public.organisation_marque from anon, authenticated;
grant select, insert, update on public.organisation_marque to authenticated;
grant all on public.organisation_marque to service_role;

create policy marque_lecture on public.organisation_marque for select to authenticated
  using (private.peut_lire(organisation_id));
create policy marque_creation on public.organisation_marque for insert to authenticated
  with check (private.est_proprietaire(organisation_id));
create policy marque_modification on public.organisation_marque for update to authenticated
  using (private.est_proprietaire(organisation_id)) with check (private.est_proprietaire(organisation_id));
