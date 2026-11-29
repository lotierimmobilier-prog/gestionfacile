-- =============================================================================
-- Candidats locataires : suivre les personnes intéressées par un logement, de la première prise de contact à la décision.
-- -----------------------------------------------------------------------------
-- Un candidat est rattaché à un logement et avance par statuts : nouveau, visite prévue, dossier reçu, retenu, refusé. Données minimales (contact,
-- revenus déclarés, notes) : aucune pièce d'identité ni justificatif n'est conservé ici. Un candidat se supprime à tout moment (droit à l'effacement).
-- Ouvert à toutes les offres. Lecture : toute l'équipe ; écriture : propriétaire, gestionnaire, assistant. Code : GF210.
-- =============================================================================
create table public.candidats (
  id                    uuid primary key default gen_random_uuid(),
  organisation_id       uuid not null references public.organisations (id) on delete cascade,
  lot_id                uuid not null references public.lots (id) on delete cascade,
  prenom                text not null default '' check (length(prenom) <= 80),
  nom                   text not null check (length(btrim(nom)) between 1 and 120),
  email                 text check (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and length(email) <= 254),
  telephone             text check (length(telephone) <= 30),
  statut                text not null default 'nouveau' check (statut in ('nouveau', 'visite', 'dossier', 'retenu', 'refuse')),
  date_visite           date,
  revenus_mensuels_cents integer check (revenus_mensuels_cents between 0 and 100000000),
  notes                 text check (length(notes) <= 1000),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index candidats_org_idx on public.candidats (organisation_id, created_at desc);
create index candidats_lot_idx on public.candidats (lot_id);
create trigger candidats_touch before update on public.candidats for each row execute function private.touch_updated_at();
create trigger candidats_journal after insert or update or delete on public.candidats for each row execute function private.journaliser();

create function private.verifier_candidat() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.lots where id = new.lot_id and organisation_id = new.organisation_id) then
    raise exception 'Ce logement n''existe pas dans votre compte.' using errcode = 'GF210';
  end if;
  return new;
end $$;
create trigger candidats_verifier before insert or update of lot_id on public.candidats for each row execute function private.verifier_candidat();

alter table public.candidats enable row level security;
revoke all on public.candidats from anon, authenticated;
grant select, insert, update, delete on public.candidats to authenticated;
grant all on public.candidats to service_role;
create policy candidats_lecture on public.candidats for select to authenticated using (private.peut_lire(organisation_id));
create policy candidats_creation on public.candidats for insert to authenticated with check (private.peut_gerer(organisation_id));
create policy candidats_modification on public.candidats for update to authenticated using (private.peut_gerer(organisation_id)) with check (private.peut_gerer(organisation_id));
create policy candidats_suppression on public.candidats for delete to authenticated using (private.peut_gerer(organisation_id));
