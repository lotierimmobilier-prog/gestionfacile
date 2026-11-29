-- =============================================================================
-- Messagerie avec les locataires : un message écrit depuis la fiche de location, envoyé par e-mail au nom du bailleur, avec l'historique.
-- -----------------------------------------------------------------------------
-- L'envoi se fait côté serveur (SMTP) ; la base garde la trace de chaque message (qui, à qui, quoi, quand, réussi ou non). Une trace ne se modifie ni ne se supprime.
-- Les réponses du locataire arrivent dans la boîte du bailleur (adresse de réponse) : il n'y a pas de boîte de réception dans Quittancio.
-- Limite : 20 messages par location et par jour, contre l'abus. Code : GF220.
-- =============================================================================
create table public.messages_locataires (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  bail_id         uuid not null references public.baux (id) on delete cascade,
  destinataire    text not null check (destinataire ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and length(destinataire) <= 254),
  objet           text not null check (length(btrim(objet)) between 1 and 200),
  corps           text not null check (length(btrim(corps)) between 1 and 5000),
  statut          text not null check (statut in ('envoye', 'echec')),
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);
create index messages_locataires_bail_idx on public.messages_locataires (bail_id, created_at desc);
create trigger messages_locataires_journal after insert on public.messages_locataires for each row execute function private.journaliser();

alter table public.messages_locataires enable row level security;
revoke all on public.messages_locataires from anon, authenticated;
grant select on public.messages_locataires to authenticated;
grant all on public.messages_locataires to service_role;
create policy messages_locataires_lecture on public.messages_locataires for select to authenticated using (private.peut_lire(organisation_id));

-- Combien de messages cette location peut encore envoyer aujourd'hui (fenêtre glissante de 24 heures).
create function public.messages_restants(p_bail uuid) returns integer
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.baux where id = p_bail;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  return greatest(0, 20 - (select count(*) from public.messages_locataires where bail_id = p_bail and created_at > now() - interval '1 day')::integer);
end $$;

create function public.tracer_message_locataire(p_bail uuid, p_destinataire text, p_objet text, p_corps text, p_reussi boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_id uuid;
begin
  select organisation_id into v_org from public.baux where id = p_bail;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if lower(btrim(coalesce(p_destinataire, ''))) !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'L''adresse e-mail du destinataire n''est pas valable.' using errcode = 'GF220';
  end if;
  -- Le destinataire doit être un locataire de cette location : on n'écrit pas à une adresse quelconque depuis un bail.
  if not exists (select 1 from public.bail_parties bp join public.locataires l on l.id = bp.locataire_id where bp.bail_id = p_bail and lower(btrim(l.email)) = lower(btrim(p_destinataire))) then
    raise exception 'Cette adresse n''est pas celle d''un locataire de cette location.' using errcode = 'GF220';
  end if;
  if length(btrim(coalesce(p_objet, ''))) not between 3 and 200 then raise exception 'L''objet est trop court ou trop long.' using errcode = 'GF220'; end if;
  if length(btrim(coalesce(p_corps, ''))) not between 1 and 5000 then raise exception 'Le message est vide ou dépasse 5 000 caractères.' using errcode = 'GF220'; end if;
  insert into public.messages_locataires (organisation_id, bail_id, destinataire, objet, corps, statut, created_by)
  values (v_org, p_bail, lower(btrim(p_destinataire)), btrim(p_objet), btrim(p_corps), case when p_reussi then 'envoye' else 'echec' end, (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.messages_restants(uuid), public.tracer_message_locataire(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.messages_restants(uuid), public.tracer_message_locataire(uuid, text, text, text, boolean) to authenticated, service_role;
