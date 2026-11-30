-- =============================================================================
-- Relances d'impayés : délais réglables par compte. Code : GF072.
-- -----------------------------------------------------------------------------
-- Les délais des quatre niveaux (J+6, J+12, J+15, J+30 par défaut, table relances_niveaux) sont une pratique de gestion, pas une règle de loi :
-- chaque compte peut les avancer ou les reculer. Une ligne par niveau et par compte ; sans ligne, le délai par défaut s'applique.
-- Règles : de 1 à 90 jours, et STRICTEMENT croissants d'un niveau au suivant (sinon un niveau n'arriverait jamais).
-- Toujours comptés depuis l'échéance du plus ancien loyer impayé. Aucune relance déjà enregistrée n'est touchée : changer les délais ne
-- renvoie rien et n'annule rien, cela ne joue que pour les prochains passages.
-- =============================================================================

create table public.relances_delais (
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  niveau          integer not null references public.relances_niveaux (niveau),
  jours           integer not null check (jours between 1 and 90),
  updated_by      uuid default auth.uid(),
  updated_at      timestamptz not null default now(),
  primary key (organisation_id, niveau)
);
create trigger relances_delais_journal after insert or update or delete on public.relances_delais for each row execute function private.journaliser();
alter table public.relances_delais enable row level security;
revoke all on public.relances_delais from anon, authenticated;
grant select on public.relances_delais to authenticated;
grant all on public.relances_delais to service_role;
create policy relances_delais_lecture on public.relances_delais for select to authenticated using (private.peut_lire(organisation_id));

-- Même fonction qu'avant : seul le calcul du niveau change (délai du compte, à défaut délai par défaut).
create or replace function private.relance_due(p_bail uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid; v_depuis date; v_reste bigint; v_jours integer; v_niveau integer; v_dernier integer;
begin
  select organisation_id into v_org from public.baux where id = p_bail;
  select min(date_echeance), sum(reste_cents) into v_depuis, v_reste from public.echeances_etat where bail_id = p_bail and en_retard;
  if v_depuis is null then return null; end if;
  v_jours := current_date - v_depuis;
  select max(n.niveau) into v_niveau from public.relances_niveaux n
   where coalesce((select d.jours from public.relances_delais d where d.organisation_id = v_org and d.niveau = n.niveau), n.jours) <= v_jours;
  select max(niveau) into v_dernier from public.relances where bail_id = p_bail and impaye_depuis = v_depuis;
  if v_niveau is null or v_niveau <= coalesce(v_dernier, 0) then return null; end if;
  return jsonb_build_object('niveau', v_niveau, 'jours_retard', v_jours, 'reste_cents', v_reste, 'impaye_depuis', v_depuis,
    'recommande', (select recommande from public.relances_niveaux where niveau = v_niveau));
end $$;

-- Les délais en vigueur pour un compte, niveau par niveau.
create function public.relances_delais_du_compte(p_org uuid)
returns table (niveau integer, jours integer, jours_defaut integer, libelle text, recommande boolean, personnalise boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.peut_lire(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  return query
    select n.niveau, coalesce(d.jours, n.jours), n.jours, n.libelle, n.recommande, d.jours is not null
      from public.relances_niveaux n left join public.relances_delais d on d.organisation_id = p_org and d.niveau = n.niveau
     order by n.niveau;
end $$;

-- p_delais : les quatre délais, dans l'ordre des niveaux ; null rétablit les délais par défaut.
create function public.regler_delais_relances(p_org uuid, p_delais integer[]) returns void
language plpgsql security definer set search_path = '' as $$
declare i integer;
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if p_delais is null then
    delete from public.relances_delais where organisation_id = p_org;
    return;
  end if;
  if coalesce(array_length(p_delais, 1), 0) <> (select count(*) from public.relances_niveaux) then
    raise exception 'Indiquez un délai pour chacune des quatre lettres.' using errcode = 'GF072';
  end if;
  for i in 1 .. array_length(p_delais, 1) loop
    if p_delais[i] is null or p_delais[i] not between 1 and 90 then
      raise exception 'Chaque délai se compte en jours, de 1 à 90.' using errcode = 'GF072';
    end if;
    if i > 1 and p_delais[i] <= p_delais[i - 1] then
      raise exception 'Chaque lettre doit partir après la précédente : les délais vont en augmentant.' using errcode = 'GF072';
    end if;
  end loop;
  delete from public.relances_delais where organisation_id = p_org;
  insert into public.relances_delais (organisation_id, niveau, jours, updated_by)
    select p_org, n.niveau, p_delais[n.niveau], (select auth.uid()) from public.relances_niveaux n;
end $$;

revoke execute on function public.relances_delais_du_compte(uuid), public.regler_delais_relances(uuid, integer[]) from public, anon;
grant execute on function public.relances_delais_du_compte(uuid), public.regler_delais_relances(uuid, integer[]) to authenticated, service_role;
