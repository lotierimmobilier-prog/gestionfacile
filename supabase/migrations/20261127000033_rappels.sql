-- =============================================================================
-- Tâches et échéances : ce que le bailleur veut ne pas oublier (relever un compteur, renouveler une assurance, appeler un artisan…).
-- -----------------------------------------------------------------------------
-- Une échéance, un titre, éventuellement un logement ; une tâche peut se répéter chaque mois, trimestre ou année : en la cochant, la suivante est créée.
-- Les tâches en retard ou proches apparaissent sur le tableau de bord. Lecture : toute l'équipe ; écriture : propriétaire, gestionnaire, assistant. Code : GF170.
-- =============================================================================
create table public.rappels (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  lot_id          uuid references public.lots (id) on delete cascade,
  titre           text not null check (length(btrim(titre)) between 1 and 160),
  notes           text check (length(notes) <= 1000),
  echeance        date not null,
  repetition      text not null default 'aucune' check (repetition in ('aucune', 'mensuelle', 'trimestrielle', 'annuelle')),
  fait_le         date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index rappels_org_idx on public.rappels (organisation_id, echeance) where fait_le is null;
create trigger rappels_touch before update on public.rappels for each row execute function private.touch_updated_at();
create trigger rappels_journal after insert or update or delete on public.rappels for each row execute function private.journaliser();

create function private.verifier_rappel() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.lot_id is not null and not exists (select 1 from public.lots where id = new.lot_id and organisation_id = new.organisation_id) then
    raise exception 'Ce logement n''existe pas dans votre compte.' using errcode = 'GF170';
  end if;
  return new;
end $$;
create trigger rappels_verifier before insert or update on public.rappels for each row execute function private.verifier_rappel();

-- Coche une tâche. Si elle se répète, la suivante est créée à la date suivante (calculée depuis l'échéance, pas depuis aujourd'hui).
create function public.terminer_rappel(p_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.rappels; v_suivante date; v_id uuid;
begin
  select * into r from public.rappels where id = p_id for update;
  if r.id is null or not private.peut_gerer(r.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if r.fait_le is not null then return null; end if;
  update public.rappels set fait_le = current_date where id = r.id;
  if r.repetition = 'aucune' then return null; end if;
  v_suivante := (r.echeance + case r.repetition when 'mensuelle' then interval '1 month' when 'trimestrielle' then interval '3 months' else interval '1 year' end)::date;
  insert into public.rappels (organisation_id, lot_id, titre, notes, echeance, repetition) values (r.organisation_id, r.lot_id, r.titre, r.notes, v_suivante, r.repetition) returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.terminer_rappel(uuid) from public, anon;
grant execute on function public.terminer_rappel(uuid) to authenticated, service_role;

alter table public.rappels enable row level security;
revoke all on public.rappels from anon, authenticated;
grant select, insert, update, delete on public.rappels to authenticated;
grant all on public.rappels to service_role;
create policy rappels_lecture on public.rappels for select to authenticated using (private.peut_lire(organisation_id));
create policy rappels_creation on public.rappels for insert to authenticated with check (private.peut_gerer(organisation_id));
create policy rappels_modification on public.rappels for update to authenticated using (private.peut_gerer(organisation_id)) with check (private.peut_gerer(organisation_id));
create policy rappels_suppression on public.rappels for delete to authenticated using (private.peut_gerer(organisation_id));
