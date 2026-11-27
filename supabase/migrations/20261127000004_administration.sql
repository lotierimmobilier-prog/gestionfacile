-- =============================================================================
-- Administration de la plateforme.
-- -----------------------------------------------------------------------------
-- L'administrateur de la plateforme (l'éditeur) voit la liste des comptes et
-- règle leur offre. Il ne lit pas pour autant les données des comptes : ni
-- lots, ni écritures, ni documents.
--
-- Désignation : par adresse e-mail, depuis le serveur uniquement
--     select public.admin_designer('adresse@exemple.fr');
-- Le droit n'est accordé qu'à un compte dont l'adresse est confirmée. Si le
-- compte n'existe pas encore, ou n'est pas confirmé, l'adresse attend : le
-- droit s'ouvre à l'inscription ou à la confirmation.
-- Aucune adresse n'est écrite dans les migrations.
-- =============================================================================

create table public.administrateurs (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
-- Adresses désignées qui n'ont pas encore de compte confirmé.
create table private.administrateurs_attendus (
  email      text primary key check (email = lower(trim(email))),
  created_at timestamptz not null default now()
);

alter table public.administrateurs enable row level security;
revoke all on public.administrateurs from anon, authenticated;
grant select on public.administrateurs to authenticated;
grant all on public.administrateurs to service_role;
-- Chacun ne voit que sa propre ligne : la liste des administrateurs n'est pas publique.
create policy administrateurs_lecture on public.administrateurs for select to authenticated
  using (user_id = (select auth.uid()));

create function public.est_admin_plateforme() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.administrateurs where user_id = (select auth.uid()))
$$;

create function public.admin_designer(p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(trim(p_email));
  v_user  uuid;
begin
  select id into v_user from auth.users where lower(email) = v_email and email_confirmed_at is not null;
  if v_user is not null then
    insert into public.administrateurs (user_id) values (v_user) on conflict do nothing;
    delete from private.administrateurs_attendus where email = v_email;
    return 'actif';
  end if;
  insert into private.administrateurs_attendus (email) values (v_email) on conflict do nothing;
  return 'en attente';
end $$;

create function public.admin_retirer(p_email text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.administrateurs_attendus where email = lower(trim(p_email));
  delete from public.administrateurs a using auth.users u where u.id = a.user_id and lower(u.email) = lower(trim(p_email));
end $$;

-- À l'inscription ou à la confirmation de l'adresse : une adresse attendue devient administratrice.
create function private.promouvoir_administrateur() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email_confirmed_at is not null
     and exists (select 1 from private.administrateurs_attendus where email = lower(new.email)) then
    insert into public.administrateurs (user_id) values (new.id) on conflict do nothing;
    delete from private.administrateurs_attendus where email = lower(new.email);
  end if;
  return new;
end $$;
create trigger on_auth_user_admin after insert or update of email_confirmed_at, email on auth.users
  for each row execute function private.promouvoir_administrateur();

-- Liste des comptes : les seules informations que l'administrateur voit.
create function public.admin_organisations()
returns table (id uuid, nom text, type public.organisation_type, cree_le timestamptz,
               plan_code text, statut public.abonnement_statut, essai_fin date, lots integer, membres integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_admin_plateforme() then
    raise exception 'Action réservée à l''administration de la plateforme.' using errcode = '42501';
  end if;
  return query
    select o.id, o.nom, o.type, o.created_at, a.plan_code, a.statut, a.essai_fin,
           private.lots_comptes(o.id),
           (select count(*)::integer from public.organisation_membres m where m.organisation_id = o.id)
      from public.organisations o join public.abonnements a on a.organisation_id = o.id
     order by o.created_at desc;
end $$;

create function public.admin_changer_offre(p_org uuid, p_plan text, p_statut public.abonnement_statut, p_essai_fin date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_admin_plateforme() then
    raise exception 'Action réservée à l''administration de la plateforme.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.plans where code = p_plan) then
    raise exception 'Offre inconnue.' using errcode = 'GF005';
  end if;
  if p_statut = 'essai' and p_essai_fin is null then
    raise exception 'Un essai a une date de fin.' using errcode = 'GF005';
  end if;
  update public.abonnements
     set plan_code = p_plan, statut = p_statut, essai_fin = case when p_statut = 'essai' then p_essai_fin end
   where organisation_id = p_org;
  if not found then
    raise exception 'Compte introuvable.' using errcode = 'GF005';
  end if;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
-- La désignation ne passe que par le serveur.
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;
