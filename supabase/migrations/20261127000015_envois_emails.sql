-- =============================================================================
-- Envoi des documents par e-mail : la trace de chaque envoi.
-- -----------------------------------------------------------------------------
-- L'envoi lui-même se fait côté serveur, par SMTP. Chaque tentative laisse une
-- ligne ici, réussie ou non : qui, à qui, quoi, quand. Une trace ne se modifie
-- ni ne se supprime. Code : GF090.
-- =============================================================================
create table public.envois_emails (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  bail_id         uuid not null references public.baux (id) on delete cascade,
  nature          text not null check (nature in ('quittance', 'relance')),
  reference_id    uuid not null,            -- l'échéance ou la relance concernée
  destinataire    text not null check (destinataire ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and length(destinataire) <= 254),
  objet           text not null check (length(objet) between 1 and 200),
  statut          text not null check (statut in ('envoye', 'echec')),
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);
create index envois_emails_bail_idx on public.envois_emails (bail_id, created_at desc);
create trigger envois_emails_journal after insert on public.envois_emails for each row execute function private.journaliser();

create function public.tracer_envoi(p_bail uuid, p_nature text, p_reference uuid, p_destinataire text, p_objet text, p_reussi boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_id uuid;
begin
  select organisation_id into v_org from public.baux where id = p_bail;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if p_nature = 'quittance' and not exists (select 1 from public.echeances where id = p_reference and bail_id = p_bail)
     or p_nature = 'relance' and not exists (select 1 from public.relances where id = p_reference and bail_id = p_bail)
     or p_nature not in ('quittance', 'relance') then
    raise exception 'Ce document n''appartient pas à cette location.' using errcode = 'GF090';
  end if;
  if lower(btrim(p_destinataire)) !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'L''adresse e-mail du destinataire n''est pas valable.' using errcode = 'GF090';
  end if;
  insert into public.envois_emails (organisation_id, bail_id, nature, reference_id, destinataire, objet, statut, created_by)
  values (v_org, p_bail, p_nature, p_reference, lower(btrim(p_destinataire)), left(p_objet, 200), case when p_reussi then 'envoye' else 'echec' end, (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

alter table public.envois_emails enable row level security;
revoke all on public.envois_emails from anon, authenticated;
grant select on public.envois_emails to authenticated;
grant all on public.envois_emails to service_role;
create policy envois_emails_lecture on public.envois_emails for select to authenticated using (private.peut_lire(organisation_id));
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function public.espace_locataire(text) to anon;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;

-- Le serveur vérifie le droit d'envoyer avant de faire partir l'e-mail.
create function public.peut_gerer_bail(p_bail uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select private.peut_gerer(organisation_id) from public.baux where id = p_bail), false)
$$;
revoke execute on function public.peut_gerer_bail(uuid) from public, anon;
grant execute on function public.peut_gerer_bail(uuid) to authenticated, service_role;
