-- =============================================================================
-- Immeubles : regrouper les logements d'un même immeuble (adresse commune, totaux de loyers, logements vacants).
-- -----------------------------------------------------------------------------
-- Un immeuble appartient à un compte ; un logement peut y être rattaché (facultatif) et le quitter. Supprimer un immeuble garde ses logements.
-- Ouvert à toutes les offres. Lecture : toute l'équipe ; écriture : propriétaire, gestionnaire, assistant. Code : GF200.
-- =============================================================================
create table public.immeubles (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  nom             text not null check (length(btrim(nom)) between 1 and 120),
  adresse         text check (length(adresse) <= 200),
  code_postal     text check (code_postal ~ '^[0-9]{5}$'),
  ville           text check (length(ville) <= 100),
  notes           text check (length(notes) <= 1000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index immeubles_org_idx on public.immeubles (organisation_id, nom);
create trigger immeubles_touch before update on public.immeubles for each row execute function private.touch_updated_at();
create trigger immeubles_journal after insert or update or delete on public.immeubles for each row execute function private.journaliser();

alter table public.lots add column immeuble_id uuid references public.immeubles (id) on delete set null;
create index lots_immeuble_idx on public.lots (immeuble_id) where immeuble_id is not null;

-- Le logement et l'immeuble doivent appartenir au même compte.
create function private.verifier_lot_immeuble() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.immeuble_id is not null and not exists (select 1 from public.immeubles where id = new.immeuble_id and organisation_id = new.organisation_id) then
    raise exception 'Cet immeuble n''existe pas dans votre compte.' using errcode = 'GF200';
  end if;
  return new;
end $$;
create trigger lots_immeuble_verifier before insert or update of immeuble_id on public.lots for each row execute function private.verifier_lot_immeuble();

alter table public.immeubles enable row level security;
revoke all on public.immeubles from anon, authenticated;
grant select, insert, update, delete on public.immeubles to authenticated;
grant all on public.immeubles to service_role;
create policy immeubles_lecture on public.immeubles for select to authenticated using (private.peut_lire(organisation_id));
create policy immeubles_creation on public.immeubles for insert to authenticated with check (private.peut_gerer(organisation_id));
create policy immeubles_modification on public.immeubles for update to authenticated using (private.peut_gerer(organisation_id)) with check (private.peut_gerer(organisation_id));
create policy immeubles_suppression on public.immeubles for delete to authenticated using (private.peut_gerer(organisation_id));
