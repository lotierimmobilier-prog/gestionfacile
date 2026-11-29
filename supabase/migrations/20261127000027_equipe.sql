-- =============================================================================
-- Équipe : inviter un collaborateur (conjoint, comptable, assistant…) sur un compte. Offres payantes seulement.
-- -----------------------------------------------------------------------------
-- Le propriétaire invite une adresse e-mail avec un rôle. Il reçoit un lien secret, valable sept jours, qui n'existe en clair
-- qu'à cet instant : seule son empreinte est gardée. La personne l'ouvre, se connecte avec l'adresse invitée (confirmée), et
-- accepte : elle devient membre avec ce rôle. Le propriétaire peut annuler une invitation, changer un rôle ou retirer un membre.
-- Rien ne s'ouvre sans les deux : le lien ET l'adresse invitée. Code : GF150.
-- =============================================================================
insert into public.plan_fonctionnalites (plan_code, fonctionnalite_code) values ('plus', 'multi_utilisateurs') on conflict do nothing;

create table public.invitations (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  email           text not null check (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and length(email) <= 254 and email = lower(email)),
  role            public.membre_role not null check (role in ('gestionnaire', 'comptable', 'assistant', 'lecteur')),
  jeton_empreinte text not null unique,
  invite_par      uuid default auth.uid(),
  created_at      timestamptz not null default now(),
  expire_le       timestamptz not null default now() + interval '7 days',
  accepte_le      timestamptz,
  accepte_par     uuid,
  revoque_le      timestamptz
);
create index invitations_org_idx on public.invitations (organisation_id, created_at desc);

alter table public.invitations enable row level security;
revoke all on public.invitations from anon, authenticated;
grant select on public.invitations to authenticated;
grant all on public.invitations to service_role;
-- Seul le propriétaire voit les invitations de son compte ; l'empreinte du lien n'est jamais lue par l'interface.
create policy invitations_lecture on public.invitations for select to authenticated using (private.est_proprietaire(organisation_id));

-- Message unique pour toute invitation inutilisable (inconnue, expirée, annulée, déjà utilisée, autre adresse) : on ne renseigne pas un devineur.
create function private.invitation_perdue() returns void
language plpgsql as $$ begin raise exception 'Cette invitation n''est plus valable. Demandez-en une nouvelle à la personne qui vous a invité.' using errcode = 'GF150'; end $$;

-- Invite une adresse. Rend le lien secret, une seule fois.
create function public.inviter_membre(p_org uuid, p_email text, p_role text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_email text := lower(btrim(coalesce(p_email, ''))); v_jeton text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not private.est_proprietaire(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if not private.offre_comprend(p_org, 'multi_utilisateurs') then
    raise exception 'Inviter un collaborateur fait partie des offres Plus et Pro Agence.' using errcode = 'GF150';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or length(v_email) > 254 then
    raise exception 'L''adresse e-mail n''est pas valable.' using errcode = 'GF150';
  end if;
  if p_role not in ('gestionnaire', 'comptable', 'assistant', 'lecteur') then
    raise exception 'Ce rôle ne peut pas être proposé.' using errcode = 'GF150';
  end if;
  if exists (select 1 from public.organisation_membres m join auth.users u on u.id = m.user_id where m.organisation_id = p_org and lower(u.email) = v_email) then
    raise exception 'Cette personne fait déjà partie de l''équipe.' using errcode = 'GF150';
  end if;
  if (select count(*) from public.invitations where organisation_id = p_org and accepte_le is null and revoque_le is null and expire_le > now()) >= 20 then
    raise exception 'Trop d''invitations en attente : annulez-en avant d''en envoyer d''autres.' using errcode = 'GF150';
  end if;
  update public.invitations set revoque_le = now() where organisation_id = p_org and email = v_email and accepte_le is null and revoque_le is null;
  insert into public.invitations (organisation_id, email, role, jeton_empreinte) values (p_org, v_email, p_role::public.membre_role, private.empreinte(v_jeton));
  return v_jeton;
end $$;

create function public.revoquer_invitation(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.invitations where id = p_id;
  if v_org is null or not private.est_proprietaire(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  update public.invitations set revoque_le = now() where id = p_id and accepte_le is null and revoque_le is null;
end $$;

-- Ce que voit la personne invitée avant d'accepter. Le nom du compte n'est montré qu'à celle dont l'adresse correspond.
create function public.lire_invitation(p_jeton text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare i public.invitations; v_email text;
begin
  if length(coalesce(p_jeton, '')) < 48 or (select auth.uid()) is null then return jsonb_build_object('valide', false); end if;
  select * into i from public.invitations where jeton_empreinte = private.empreinte(p_jeton) and accepte_le is null and revoque_le is null and expire_le > now();
  if i.id is null then return jsonb_build_object('valide', false); end if;
  select lower(email) into v_email from auth.users where id = (select auth.uid()) and email_confirmed_at is not null;
  if v_email is distinct from i.email then return jsonb_build_object('valide', true, 'correspond', false); end if;
  return jsonb_build_object('valide', true, 'correspond', true, 'role', i.role, 'organisation', (select nom from public.organisations where id = i.organisation_id));
end $$;

-- Accepte l'invitation : la personne devient membre, avec le rôle proposé. Rend le compte rejoint.
create function public.accepter_invitation(p_jeton text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare i public.invitations; v_email text;
begin
  if length(coalesce(p_jeton, '')) < 48 or (select auth.uid()) is null then perform private.invitation_perdue(); end if;
  select * into i from public.invitations where jeton_empreinte = private.empreinte(p_jeton) for update;
  if i.id is null or i.accepte_le is not null or i.revoque_le is not null or i.expire_le <= now() then perform private.invitation_perdue(); end if;
  select lower(email) into v_email from auth.users where id = (select auth.uid()) and email_confirmed_at is not null;
  if v_email is distinct from i.email then perform private.invitation_perdue(); end if;
  -- Une offre qui ne comprend plus l'équipe n'accueille personne de plus.
  if not private.offre_comprend(i.organisation_id, 'multi_utilisateurs') then perform private.invitation_perdue(); end if;
  -- Déjà membre : on ne change jamais un rôle existant (surtout pas celui d'un propriétaire).
  insert into public.organisation_membres (organisation_id, user_id, role) values (i.organisation_id, (select auth.uid()), i.role) on conflict do nothing;
  update public.invitations set accepte_le = now(), accepte_par = (select auth.uid()) where id = i.id;
  return i.organisation_id;
end $$;

-- Les rôles qu'un propriétaire peut donner à un membre existant (jamais « propriétaire » ni un rôle d'espace en ligne).
create function public.changer_role_membre(p_org uuid, p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.est_proprietaire(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if p_role not in ('gestionnaire', 'comptable', 'assistant', 'lecteur') then raise exception 'Ce rôle ne peut pas être donné.' using errcode = 'GF150'; end if;
  if exists (select 1 from public.organisation_membres where organisation_id = p_org and user_id = p_user and role = 'proprietaire') then
    raise exception 'Le rôle du propriétaire du compte ne se change pas ici.' using errcode = 'GF150';
  end if;
  update public.organisation_membres set role = p_role::public.membre_role where organisation_id = p_org and user_id = p_user;
end $$;

revoke execute on function public.inviter_membre(uuid, text, text), public.revoquer_invitation(uuid), public.lire_invitation(text), public.accepter_invitation(text), public.changer_role_membre(uuid, uuid, text) from public, anon;
grant execute on function public.inviter_membre(uuid, text, text), public.revoquer_invitation(uuid), public.lire_invitation(text), public.accepter_invitation(text), public.changer_role_membre(uuid, uuid, text) to authenticated, service_role;
