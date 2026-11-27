-- =============================================================================
-- Lot 6 — relances d'impayés.
-- -----------------------------------------------------------------------------
-- Trois niveaux, selon l'ancienneté du plus vieux loyer en retard :
--   1 relance simple à partir de 5 jours, 2 seconde relance à partir de 15 jours,
--   3 mise en demeure à partir de 30 jours.
-- Un niveau ne s'envoie qu'une fois par impayé. Une relance enregistrée est une
-- trace : elle ne se modifie ni ne se supprime. Code : GF070.
-- =============================================================================

create table public.relances (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  bail_id         uuid not null references public.baux (id) on delete cascade,
  niveau          integer not null check (niveau between 1 and 3),
  date_relance    date not null default current_date,
  jours_retard    integer not null,
  reste_cents     integer not null,
  -- Date d'échéance du plus ancien loyer impayé : identifie l'impayé que la relance concerne.
  impaye_depuis   date not null,
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);
create index relances_bail_idx on public.relances (bail_id, created_at);
create trigger relances_journal after insert on public.relances for each row execute function private.journaliser();

create function private.relance_due(p_bail uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_depuis date; v_reste bigint; v_jours integer; v_niveau integer; v_dernier integer;
begin
  select min(date_echeance), sum(reste_cents) into v_depuis, v_reste from public.echeances_etat where bail_id = p_bail and en_retard;
  if v_depuis is null then return null; end if;
  v_jours := current_date - v_depuis;
  v_niveau := case when v_jours >= 30 then 3 when v_jours >= 15 then 2 when v_jours >= 5 then 1 end;
  select max(niveau) into v_dernier from public.relances where bail_id = p_bail and impaye_depuis = v_depuis;
  if v_niveau is null or v_niveau <= coalesce(v_dernier, 0) then return null; end if;
  return jsonb_build_object('niveau', v_niveau, 'jours_retard', v_jours, 'reste_cents', v_reste, 'impaye_depuis', v_depuis);
end $$;

create function public.relance_a_faire(p_bail uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.baux where id = p_bail;
  if v_org is null or not private.peut_lire(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  return private.relance_due(p_bail);
end $$;

create function public.enregistrer_relance(p_bail uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; r jsonb; v_id uuid;
begin
  select organisation_id into v_org from public.baux where id = p_bail for update;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  r := private.relance_due(p_bail);
  if r is null then raise exception 'Aucune relance n''est à faire pour cette location aujourd''hui.' using errcode = 'GF070'; end if;
  insert into public.relances (organisation_id, bail_id, niveau, jours_retard, reste_cents, impaye_depuis, created_by)
  values (v_org, p_bail, (r ->> 'niveau')::integer, (r ->> 'jours_retard')::integer, (r ->> 'reste_cents')::integer, (r ->> 'impaye_depuis')::date, (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

create view public.relances_a_faire with (security_invoker = true) as
  select b.id as bail_id, b.organisation_id, (d.r ->> 'niveau')::integer as niveau, (d.r ->> 'jours_retard')::integer as jours_retard,
         (d.r ->> 'reste_cents')::integer as reste_cents
    from public.baux b cross join lateral (select private.relance_due(b.id) as r) d
   where not b.est_demo and d.r is not null;

alter table public.relances enable row level security;
revoke all on public.relances, public.relances_a_faire from anon, authenticated;
grant select on public.relances, public.relances_a_faire to authenticated;
grant all on public.relances to service_role;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;
create policy relances_lecture on public.relances for select to authenticated using (private.peut_lire(organisation_id));
