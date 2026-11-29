-- =============================================================================
-- Clés des services externes (Stripe, DocuSeal), saisies dans l'administration de la plateforme.
-- -----------------------------------------------------------------------------
-- La valeur est CHIFFRÉE par le serveur (AES-256-GCM, clé CLE_CHIFFREMENT, qui n'est jamais en base) avant d'arriver ici : une copie de la base
-- ne donne aucune clé. Aucune fonction ne renvoie la valeur : l'administrateur ne voit que les quatre derniers caractères et la date.
-- Seul le serveur (clé de service) lit la valeur chiffrée pour s'en servir. Chaque écriture est tracée au journal, sans la valeur. Code : GF250.
-- =============================================================================

create table public.secrets_plateforme (
  cle             text primary key check (cle in ('STRIPE_CLE_SECRETE', 'NEXT_PUBLIC_STRIPE_CLE_PUBLIQUE', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_PRIX_PLUS', 'STRIPE_PRIX_PRO',
                                                  'DOCUSEAL_CLE_API', 'DOCUSEAL_URL', 'DOCUSEAL_WEBHOOK_SECRET')),
  valeur_chiffree text not null check (length(valeur_chiffree) between 20 and 4000),
  fin             text not null check (length(fin) <= 4),
  updated_by      uuid default auth.uid(),
  updated_at      timestamptz not null default now()
);
-- Le journal enregistre qui a changé quelle clé, quand, avec ses quatre derniers caractères : jamais la valeur.
create table public.secrets_plateforme_journal (
  id         bigint generated always as identity primary key,
  cle        text not null,
  action     text not null check (action in ('enregistree', 'effacee')),
  fin        text,
  user_id    uuid,
  created_at timestamptz not null default now()
);
create function private.journaliser_secret() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.secrets_plateforme_journal (cle, action, fin, user_id)
  values (coalesce(new.cle, old.cle), case when tg_op = 'DELETE' then 'effacee' else 'enregistree' end, case when tg_op = 'DELETE' then null else new.fin end, (select auth.uid()));
  return null;
end $$;
create trigger secrets_plateforme_journal after insert or update or delete on public.secrets_plateforme for each row execute function private.journaliser_secret();
alter table public.secrets_plateforme_journal enable row level security;
revoke all on public.secrets_plateforme_journal from anon, authenticated;
grant all on public.secrets_plateforme_journal to service_role;
alter table public.secrets_plateforme enable row level security;
revoke all on public.secrets_plateforme from anon, authenticated;
grant all on public.secrets_plateforme to service_role;

create function public.admin_enregistrer_secret(p_cle text, p_valeur_chiffree text, p_fin text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_admin_plateforme() then raise exception 'Action réservée à l''administration de la plateforme.' using errcode = '42501'; end if;
  insert into public.secrets_plateforme (cle, valeur_chiffree, fin) values (p_cle, p_valeur_chiffree, left(coalesce(p_fin, ''), 4))
  on conflict (cle) do update set valeur_chiffree = excluded.valeur_chiffree, fin = excluded.fin, updated_by = (select auth.uid()), updated_at = now();
end $$;

create function public.admin_effacer_secret(p_cle text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_admin_plateforme() then raise exception 'Action réservée à l''administration de la plateforme.' using errcode = '42501'; end if;
  delete from public.secrets_plateforme where cle = p_cle;
end $$;

-- Ce que l'administrateur voit : le nom de la clé, ses quatre derniers caractères, la date. Jamais la valeur.
create function public.admin_secrets_visibles() returns table (cle text, fin text, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_admin_plateforme() then raise exception 'Action réservée à l''administration de la plateforme.' using errcode = '42501'; end if;
  return query select s.cle, s.fin, s.updated_at from public.secrets_plateforme s order by s.cle;
end $$;

revoke execute on function public.admin_enregistrer_secret(text, text, text), public.admin_effacer_secret(text), public.admin_secrets_visibles() from public, anon;
grant execute on function public.admin_enregistrer_secret(text, text, text), public.admin_effacer_secret(text), public.admin_secrets_visibles() to authenticated, service_role;
