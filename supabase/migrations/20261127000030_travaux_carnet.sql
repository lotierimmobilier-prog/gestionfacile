-- =============================================================================
-- Carnet d'adresses et suivi des travaux et interventions.
-- -----------------------------------------------------------------------------
-- Carnet : les prestataires, le syndic, l'assureur, le notaire… avec leurs coordonnées.
-- Travaux : une intervention rattachée à un logement (et, si besoin, à une location et à un prestataire du carnet), avec son état,
-- ses dates et son coût ; les photos et factures se rattachent à l'intervention par l'espace de documents.
-- Ouverts à toutes les offres. Lecture : toute l'équipe ; écriture : propriétaire, gestionnaire, assistant. Code : GF160.
-- =============================================================================
create table public.contacts (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  nom             text not null check (length(btrim(nom)) between 1 and 120),
  categorie       text not null default 'prestataire' check (categorie in ('prestataire', 'syndic', 'assurance', 'notaire', 'administration', 'autre')),
  societe         text check (length(societe) <= 120),
  telephone       text check (length(telephone) <= 30),
  email           text check (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and length(email) <= 254),
  adresse         text check (length(adresse) <= 300),
  notes           text check (length(notes) <= 1000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index contacts_org_idx on public.contacts (organisation_id, nom);
create trigger contacts_touch before update on public.contacts for each row execute function private.touch_updated_at();
create trigger contacts_journal after insert or update or delete on public.contacts for each row execute function private.journaliser();

create table public.interventions (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  lot_id          uuid not null references public.lots (id) on delete cascade,
  bail_id         uuid references public.baux (id) on delete set null,
  contact_id      uuid references public.contacts (id) on delete set null,
  titre           text not null check (length(btrim(titre)) between 1 and 160),
  description     text check (length(description) <= 2000),
  nature          text not null default 'reparation' check (nature in ('reparation', 'entretien', 'amelioration', 'sinistre', 'visite', 'autre')),
  statut          text not null default 'a_faire' check (statut in ('a_faire', 'en_cours', 'termine', 'annule')),
  date_prevue     date,
  date_realisee   date,
  cout_cents      integer check (cout_cents between 0 and 1000000000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  est_demo        boolean not null default false
);
create index interventions_org_idx on public.interventions (organisation_id, created_at desc);
create index interventions_lot_idx on public.interventions (lot_id);
create trigger interventions_touch before update on public.interventions for each row execute function private.touch_updated_at();
create trigger interventions_journal after insert or update or delete on public.interventions for each row execute function private.journaliser();

-- Le logement, la location et le prestataire doivent appartenir au même compte que l'intervention.
create function private.verifier_intervention() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.lots where id = new.lot_id and organisation_id = new.organisation_id) then
    raise exception 'Ce logement n''existe pas dans votre compte.' using errcode = 'GF160';
  end if;
  if new.bail_id is not null and not exists (select 1 from public.baux where id = new.bail_id and organisation_id = new.organisation_id and lot_id = new.lot_id) then
    raise exception 'Cette location ne correspond pas à ce logement.' using errcode = 'GF160';
  end if;
  if new.contact_id is not null and not exists (select 1 from public.contacts where id = new.contact_id and organisation_id = new.organisation_id) then
    raise exception 'Ce contact n''existe pas dans votre compte.' using errcode = 'GF160';
  end if;
  if new.statut = 'termine' and new.date_realisee is null then new.date_realisee := current_date; end if;
  return new;
end $$;
create trigger interventions_verifier before insert or update on public.interventions for each row execute function private.verifier_intervention();

-- Une photo ou une facture rattachée à une intervention.
alter table public.documents add column intervention_id uuid references public.interventions (id) on delete set null;
create index documents_intervention_idx on public.documents (intervention_id) where intervention_id is not null;

create function public.rattacher_document_intervention(p_document uuid, p_intervention uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.documents; i public.interventions;
begin
  select * into d from public.documents where id = p_document;
  if d.id is null or not private.peut_gerer(d.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  select * into i from public.interventions where id = p_intervention and organisation_id = d.organisation_id;
  if i.id is null then raise exception 'Cette intervention n''existe pas dans votre compte.' using errcode = 'GF160'; end if;
  update public.documents set intervention_id = i.id, lot_id = coalesce(d.lot_id, i.lot_id) where id = d.id;
end $$;
revoke execute on function public.rattacher_document_intervention(uuid, uuid) from public, anon;
grant execute on function public.rattacher_document_intervention(uuid, uuid) to authenticated, service_role;

alter table public.contacts enable row level security;
alter table public.interventions enable row level security;
revoke all on public.contacts, public.interventions from anon, authenticated;
grant select, insert, update, delete on public.contacts, public.interventions to authenticated;
grant all on public.contacts, public.interventions to service_role;
create policy contacts_lecture on public.contacts for select to authenticated using (private.peut_lire(organisation_id));
create policy contacts_creation on public.contacts for insert to authenticated with check (private.peut_gerer(organisation_id));
create policy contacts_modification on public.contacts for update to authenticated using (private.peut_gerer(organisation_id)) with check (private.peut_gerer(organisation_id));
create policy contacts_suppression on public.contacts for delete to authenticated using (private.peut_gerer(organisation_id));
create policy interventions_lecture on public.interventions for select to authenticated using (private.peut_lire(organisation_id));
create policy interventions_creation on public.interventions for insert to authenticated with check (private.peut_gerer(organisation_id));
create policy interventions_modification on public.interventions for update to authenticated using (private.peut_gerer(organisation_id)) with check (private.peut_gerer(organisation_id));
create policy interventions_suppression on public.interventions for delete to authenticated using (private.peut_gerer(organisation_id));
