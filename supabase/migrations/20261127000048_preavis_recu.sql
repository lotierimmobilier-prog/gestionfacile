-- =============================================================================
-- Préavis du locataire : réception, méthode et courrier.
-- -----------------------------------------------------------------------------
-- Le bailleur note quand il a reçu le congé du locataire, par quelle voie (lettre recommandée avec avis de réception, acte d'un commissaire de justice,
-- remise en main propre contre récépissé ou émargement) et dépose le courrier en PDF. La fin du préavis se calcule : trois mois en location vide, un mois
-- en meublé, étudiant ou mobilité, et un mois quand le préavis est réduit (zone tendue ou cas prévus par la loi, justificatif à l'appui).
-- Un préavis par bail, modifiable tant que le bail n'est pas terminé. Code : GF290.
-- =============================================================================

create table public.preavis_recus (
  bail_id         uuid primary key references public.baux (id) on delete cascade,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  recu_le         date not null,
  mode            text not null check (mode in ('lrar', 'commissaire', 'main_propre')),
  reduit          boolean not null default false,
  fin_preavis     date not null,
  document_id     uuid references public.documents (id) on delete set null,
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create trigger preavis_recus_journal after insert or update or delete on public.preavis_recus for each row execute function private.journaliser();
alter table public.preavis_recus enable row level security;
revoke all on public.preavis_recus from anon, authenticated;
grant select on public.preavis_recus to authenticated;
grant all on public.preavis_recus to service_role;
create policy preavis_recus_lecture on public.preavis_recus for select to authenticated using (private.peut_lire(organisation_id));

create function public.enregistrer_preavis(p_bail uuid, p_recu_le date, p_mode text, p_reduit boolean, p_document uuid) returns date
language plpgsql security definer set search_path = '' as $$
declare b public.baux; v_mois integer; v_fin date;
begin
  select * into b from public.baux where id = p_bail for update;
  if b.id is null or not private.peut_gerer(b.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if b.statut <> 'actif' then raise exception 'Ce bail est terminé.' using errcode = 'GF290'; end if;
  if b.type not in ('vide', 'meuble', 'etudiant', 'mobilite') then
    raise exception 'Le préavis du locataire d''un bail commercial, professionnel ou de garage suit d''autres règles : il ne se calcule pas ici.' using errcode = 'GF290';
  end if;
  if p_recu_le is null or p_recu_le > current_date then raise exception 'La date de réception ne peut pas être dans le futur.' using errcode = 'GF290'; end if;
  if p_mode is null or p_mode not in ('lrar', 'commissaire', 'main_propre') then raise exception 'Choisissez comment le préavis a été reçu.' using errcode = 'GF290'; end if;
  if p_document is not null and not exists (select 1 from public.documents where id = p_document and organisation_id = b.organisation_id) then
    raise exception 'Ce courrier n''existe pas dans votre compte.' using errcode = 'GF290';
  end if;
  v_mois := case when coalesce(p_reduit, false) or b.type in ('meuble', 'etudiant', 'mobilite') then 1 else 3 end;
  v_fin := (p_recu_le + make_interval(months => v_mois))::date;
  insert into public.preavis_recus (bail_id, organisation_id, recu_le, mode, reduit, fin_preavis, document_id)
  values (p_bail, b.organisation_id, p_recu_le, p_mode, coalesce(p_reduit, false), v_fin, p_document)
  on conflict (bail_id) do update set recu_le = excluded.recu_le, mode = excluded.mode, reduit = excluded.reduit, fin_preavis = excluded.fin_preavis,
    document_id = coalesce(excluded.document_id, public.preavis_recus.document_id), updated_at = now();
  return v_fin;
end $$;

create function public.retirer_preavis(p_bail uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.baux where id = p_bail;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  delete from public.preavis_recus where bail_id = p_bail;
end $$;

revoke execute on function public.enregistrer_preavis(uuid, date, text, boolean, uuid), public.retirer_preavis(uuid) from public, anon;
grant execute on function public.enregistrer_preavis(uuid, date, text, boolean, uuid), public.retirer_preavis(uuid) to authenticated, service_role;
