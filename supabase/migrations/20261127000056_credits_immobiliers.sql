-- =============================================================================
-- Crédit immobilier d'un logement : capital, taux, durée, assurance. Sert au tableau d'amortissement et au calcul de la rentabilité mensuelle
-- (loyers encaissés, dépenses, mensualité du crédit, cash-flow). Un seul crédit par logement. Montants en centimes entiers ; le taux est en points
-- de base (350 = 3,50 %). Lecture : toute l'équipe ; écriture : propriétaire, gestionnaire, assistant. Code : GF220.
-- =============================================================================
create table public.credits_immobiliers (
  id                         uuid primary key default gen_random_uuid(),
  organisation_id            uuid not null references public.organisations (id) on delete cascade,
  lot_id                     uuid not null unique references public.lots (id) on delete cascade,
  banque                     text check (length(banque) <= 120),
  capital_cents              integer not null check (capital_cents > 0 and capital_cents <= 2000000000),
  taux_bp                    integer not null check (taux_bp between 0 and 3000),
  duree_mois                 integer not null check (duree_mois between 1 and 480),
  date_debut                 date not null,
  assurance_mensuelle_cents  integer not null default 0 check (assurance_mensuelle_cents between 0 and 10000000),
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now()
);
create index credits_immobiliers_org_idx on public.credits_immobiliers (organisation_id);
create trigger credits_immobiliers_touch before update on public.credits_immobiliers for each row execute function private.touch_updated_at();
create trigger credits_immobiliers_journal after insert or update or delete on public.credits_immobiliers for each row execute function private.journaliser();

create function private.verifier_credit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.lots where id = new.lot_id and organisation_id = new.organisation_id) then
    raise exception 'Ce logement n''existe pas dans votre compte.' using errcode = 'GF220';
  end if;
  return new;
end $$;
create trigger credits_immobiliers_verifier before insert or update of lot_id, organisation_id on public.credits_immobiliers for each row execute function private.verifier_credit();

alter table public.credits_immobiliers enable row level security;
revoke all on public.credits_immobiliers from anon, authenticated;
grant select, insert, update, delete on public.credits_immobiliers to authenticated;
grant all on public.credits_immobiliers to service_role;
create policy credits_lecture on public.credits_immobiliers for select to authenticated using (private.peut_lire(organisation_id));
create policy credits_creation on public.credits_immobiliers for insert to authenticated with check (private.peut_gerer(organisation_id));
create policy credits_modification on public.credits_immobiliers for update to authenticated using (private.peut_gerer(organisation_id)) with check (private.peut_gerer(organisation_id));
create policy credits_suppression on public.credits_immobiliers for delete to authenticated using (private.peut_gerer(organisation_id));
