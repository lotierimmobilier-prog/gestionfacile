-- =============================================================================
-- Espace de documents : PDF légers uniquement.
-- -----------------------------------------------------------------------------
-- Bail, état des lieux, attestation d'assurance, diagnostics, factures… rangés par logement ou par location.
-- Choix pour garder la base légère et le coût nul :
--   * PDF seulement (en-tête vérifié), 2 Mo au plus par fichier, aucun contenu actif (JavaScript, lancement, fichier joint) ;
--   * un espace limité par offre (plans.stockage_max_octets, réglable dans l'administration) ;
--   * le contenu est gardé en binaire compact, dans une table à part : lister les documents ne lit jamais un fichier ;
--   * le contenu ne se lit que par fonction, après vérification du droit d'accès.
-- Code : GF130.
-- =============================================================================
alter table public.plans add column stockage_max_octets bigint not null default 10485760 check (stockage_max_octets between 0 and 5368709120);
update public.plans set stockage_max_octets = case code when 'gratuit' then 10 * 1048576 when 'plus' then 100 * 1048576 else 500 * 1048576 end;

create table public.documents (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  bail_id         uuid references public.baux (id) on delete set null,
  lot_id          uuid references public.lots (id) on delete set null,
  categorie       text not null check (categorie in ('bail', 'etat_des_lieux', 'assurance', 'diagnostic', 'facture', 'courrier', 'autre')),
  nom             text not null check (length(btrim(nom)) between 1 and 200),
  taille_octets   integer not null check (taille_octets between 1 and 2097152),
  empreinte       text not null check (empreinte ~ '^[0-9a-f]{64}$'),
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);
create index documents_org_idx on public.documents (organisation_id, created_at desc);
create index documents_bail_idx on public.documents (bail_id) where bail_id is not null;
create trigger documents_journal after insert or delete on public.documents for each row execute function private.journaliser();

create table public.documents_contenus (
  document_id uuid primary key references public.documents (id) on delete cascade,
  contenu     bytea not null
);

-- L'espace utilisé et l'espace de l'offre.
create function private.stockage_max(p_org uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.stockage_max_octets from public.abonnements a join public.plans p on p.code = a.plan_code where a.organisation_id = p_org),
                  (select stockage_max_octets from public.plans where code = 'gratuit'))
$$;
create view public.stockage_documents with (security_invoker = false) as
  select o.id as organisation_id, coalesce((select sum(d.taille_octets) from public.documents d where d.organisation_id = o.id), 0)::bigint as utilise_octets,
         private.stockage_max(o.id) as max_octets
    from public.organisations o where private.peut_lire(o.id);

create function public.ajouter_document(p_org uuid, p_nom text, p_categorie text, p_bail uuid, p_lot uuid, p_base64 text, p_empreinte text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_octets bytea; v_taille integer; v_utilise bigint; v_max bigint; v_id uuid;
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if p_categorie not in ('bail', 'etat_des_lieux', 'assurance', 'diagnostic', 'facture', 'courrier', 'autre') then raise exception 'Choisissez le type de document.' using errcode = 'GF130'; end if;
  if length(btrim(coalesce(p_nom, ''))) not between 1 and 200 then raise exception 'Le nom du document est vide ou trop long.' using errcode = 'GF130'; end if;
  if coalesce(p_empreinte, '') !~ '^[0-9a-f]{64}$' then raise exception 'Empreinte du fichier invalide.' using errcode = 'GF130'; end if;
  if length(coalesce(p_base64, '')) > 2900000 then raise exception 'Ce document dépasse 2 Mo. Seuls les PDF légers sont acceptés : compressez-le avant de le déposer.' using errcode = 'GF130'; end if;
  begin v_octets := decode(coalesce(p_base64, ''), 'base64'); exception when others then raise exception 'Ce fichier est illisible.' using errcode = 'GF130'; end;
  v_taille := coalesce(length(v_octets), 0);
  if v_taille = 0 then raise exception 'Ce fichier est vide.' using errcode = 'GF130'; end if;
  if v_taille > 2097152 then raise exception 'Ce document dépasse 2 Mo. Seuls les PDF légers sont acceptés : compressez-le avant de le déposer.' using errcode = 'GF130'; end if;
  if substring(v_octets from 1 for 5) <> '\x255044462d'::bytea then raise exception 'Seuls les fichiers PDF sont acceptés.' using errcode = 'GF130'; end if;
  if p_bail is not null and not exists (select 1 from public.baux where id = p_bail and organisation_id = p_org) then raise exception 'Cette location n''existe pas dans votre compte.' using errcode = 'GF130'; end if;
  if p_lot is not null and not exists (select 1 from public.lots where id = p_lot and organisation_id = p_org) then raise exception 'Ce logement n''existe pas dans votre compte.' using errcode = 'GF130'; end if;
  -- Un seul dépôt à la fois par compte : le calcul de l'espace restant ne peut pas être dépassé par deux envois simultanés.
  perform 1 from public.organisations where id = p_org for update;
  select coalesce(sum(taille_octets), 0) into v_utilise from public.documents where organisation_id = p_org;
  v_max := private.stockage_max(p_org);
  if v_utilise + v_taille > v_max then
    raise exception 'Votre espace de documents est plein (% Mo utilisés sur % Mo). Supprimez un document ou passez à l''offre supérieure.',
      round(v_utilise / 1048576.0, 1), round(v_max / 1048576.0, 1) using errcode = 'GF130';
  end if;
  insert into public.documents (organisation_id, bail_id, lot_id, categorie, nom, taille_octets, empreinte)
  values (p_org, p_bail, p_lot, p_categorie, btrim(p_nom), v_taille, p_empreinte) returning id into v_id;
  insert into public.documents_contenus (document_id, contenu) values (v_id, v_octets);
  return v_id;
end $$;

create function public.lire_document(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d public.documents;
begin
  select * into d from public.documents where id = p_id;
  if d.id is null or not private.peut_lire(d.organisation_id) then return null; end if;
  return jsonb_build_object('nom', d.nom, 'base64', (select encode(contenu, 'base64') from public.documents_contenus where document_id = d.id));
end $$;

create function public.supprimer_document(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.documents;
begin
  select * into d from public.documents where id = p_id for update;
  if d.id is null or not private.peut_gerer(d.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  delete from public.documents where id = p_id;
end $$;

-- L'administration règle l'espace de chaque offre, et chaque changement est tracé.
create function public.admin_changer_stockage(p_plan text, p_octets bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_avant bigint;
begin
  if not public.est_admin_plateforme() then raise exception 'Action réservée à l''administration de la plateforme.' using errcode = '42501'; end if;
  if p_octets is null or p_octets < 0 or p_octets > 5368709120 then raise exception 'L''espace d''une offre va de 0 à 5 Go.' using errcode = 'GF005'; end if;
  select stockage_max_octets into v_avant from public.plans where code = p_plan for update;
  if not found then raise exception 'Offre inconnue.' using errcode = 'GF005'; end if;
  update public.plans set stockage_max_octets = p_octets where code = p_plan;
  insert into public.admin_journal (user_id, action, details) values ((select auth.uid()), 'stockage_offre', jsonb_build_object('offre', p_plan, 'avant', v_avant, 'apres', p_octets));
end $$;

alter table public.documents enable row level security;
alter table public.documents_contenus enable row level security;
revoke all on public.documents, public.documents_contenus, public.stockage_documents from anon, authenticated;
grant select on public.documents, public.stockage_documents to authenticated;
grant all on public.documents, public.documents_contenus to service_role;
create policy documents_lecture on public.documents for select to authenticated using (private.peut_lire(organisation_id));
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function public.espace_locataire(text) to anon;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;
revoke execute on function public.relances_auto_a_faire(), public.enregistrer_relance_auto(uuid) from authenticated;
revoke execute on function public.connexions_a_synchroniser(uuid), public.noter_synchro(uuid, text, boolean), public.importer_operations_banque(uuid, jsonb) from authenticated;
revoke execute on function public.envois_auto_a_faire() from authenticated;
