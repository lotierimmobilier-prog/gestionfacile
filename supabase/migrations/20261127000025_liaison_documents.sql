-- =============================================================================
-- Liaison avec Signabail et Constatio : le bail signé et l'état des lieux arrivent seuls dans les documents.
-- -----------------------------------------------------------------------------
-- Signabail (bail signé) et Constatio (état des lieux terminé) envoient un message signé à Quittancio. Le serveur vérifie la
-- signature, puis la base :
--   * retrouve le compte : l'adresse e-mail du titulaire du compte Quittancio doit être celle du compte Signabail ou Constatio
--     (adresses vérifiées des deux côtés), ET le titulaire doit avoir activé la liaison. Rien n'est jamais reçu sans son accord ;
--   * range le PDF dans les documents (mêmes règles que le dépôt à la main : PDF léger, 2 Mo, espace de l'offre) ;
--   * le rattache au logement (même adresse), puis à la location (même nom de locataire) ;
--   * ne le partage avec le locataire que si le titulaire l'a demandé (« partage automatique »), jamais par défaut ;
--   * ne reçoit jamais deux fois le même message (identifiant unique), et garde le journal de ce qui est arrivé ou refusé.
-- Code : GF140.
-- =============================================================================
create table public.reglages_liaison (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  signabail_actif boolean not null default false,
  constatio_actif boolean not null default false,
  partage_auto    boolean not null default false,
  updated_by      uuid default auth.uid(),
  updated_at      timestamptz not null default now()
);
create trigger reglages_liaison_journal after insert or update on public.reglages_liaison for each row execute function private.journaliser();

create function public.regler_liaison(p_org uuid, p_signabail boolean, p_constatio boolean, p_partage boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.est_proprietaire(p_org) then raise exception 'Seul le titulaire du compte règle la liaison avec Signabail et Constatio.' using errcode = '42501'; end if;
  insert into public.reglages_liaison (organisation_id, signabail_actif, constatio_actif, partage_auto)
  values (p_org, coalesce(p_signabail, false), coalesce(p_constatio, false), coalesce(p_partage, false))
  on conflict (organisation_id) do update set signabail_actif = excluded.signabail_actif, constatio_actif = excluded.constatio_actif,
     partage_auto = excluded.partage_auto, updated_by = (select auth.uid()), updated_at = now();
end $$;

create table public.liaison_documents (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  source          text not null check (source in ('signabail', 'constatio')),
  message_id      text not null check (length(message_id) between 1 and 200),
  type            text not null check (type in ('bail.signe', 'edl.termine')),
  nom             text not null check (length(nom) <= 200),
  statut          text not null check (statut in ('recu', 'refuse')),
  motif           text check (length(motif) <= 400),
  document_id     uuid references public.documents (id) on delete set null,
  rattache_a      text check (rattache_a in ('location', 'logement', 'aucun')),
  created_at      timestamptz not null default now(),
  unique (organisation_id, source, message_id)
);
create index liaison_documents_org_idx on public.liaison_documents (organisation_id, created_at desc);

-- Pour comparer des adresses et des noms : sans accent, sans casse, sans ponctuation.
create function private.norm_texte(t text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(lower(translate(coalesce(t, ''), 'àâäáãéèêëíìîïóòôöõúùûüçñœÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ', 'aaaaaeeeeiiiiooooouuuucnoAAAEEEEIIOOUUUC')), '[^a-z0-9]+', ' ', 'g'))
$$;

-- Le cœur du dépôt, commun au dépôt à la main et à la liaison : taille, PDF, espace de l'offre. Les contrôles de droit se font avant.
create function private.deposer_document(p_org uuid, p_nom text, p_categorie text, p_bail uuid, p_lot uuid, p_octets bytea, p_empreinte text, p_partage boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_taille integer := coalesce(length(p_octets), 0); v_utilise bigint; v_max bigint; v_id uuid;
begin
  if v_taille = 0 then raise exception 'Ce fichier est vide.' using errcode = 'GF130'; end if;
  if v_taille > 2097152 then raise exception 'Ce document dépasse 2 Mo. Seuls les PDF légers sont acceptés : compressez-le avant de le déposer.' using errcode = 'GF130'; end if;
  if substring(p_octets from 1 for 5) <> '\x255044462d'::bytea then raise exception 'Seuls les fichiers PDF sont acceptés.' using errcode = 'GF130'; end if;
  -- Un seul dépôt à la fois par compte : l'espace restant ne peut pas être dépassé par deux envois simultanés.
  perform 1 from public.organisations where id = p_org for update;
  select coalesce(sum(taille_octets), 0) into v_utilise from public.documents where organisation_id = p_org;
  v_max := private.stockage_max(p_org);
  if v_utilise + v_taille > v_max then
    raise exception 'Votre espace de documents est plein (% Mo utilisés sur % Mo). Supprimez un document ou passez à l''offre supérieure.',
      round(v_utilise / 1048576.0, 1), round(v_max / 1048576.0, 1) using errcode = 'GF130';
  end if;
  insert into public.documents (organisation_id, bail_id, lot_id, categorie, nom, taille_octets, empreinte, visible_locataire)
  values (p_org, p_bail, p_lot, p_categorie, btrim(p_nom), v_taille, p_empreinte, coalesce(p_partage, false)) returning id into v_id;
  insert into public.documents_contenus (document_id, contenu) values (v_id, p_octets);
  return v_id;
end $$;

create or replace function public.ajouter_document(p_org uuid, p_nom text, p_categorie text, p_bail uuid, p_lot uuid, p_base64 text, p_empreinte text, p_partage boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_octets bytea;
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if p_categorie not in ('bail', 'etat_des_lieux', 'assurance', 'diagnostic', 'facture', 'courrier', 'autre') then raise exception 'Choisissez le type de document.' using errcode = 'GF130'; end if;
  if length(btrim(coalesce(p_nom, ''))) not between 1 and 200 then raise exception 'Le nom du document est vide ou trop long.' using errcode = 'GF130'; end if;
  if coalesce(p_empreinte, '') !~ '^[0-9a-f]{64}$' then raise exception 'Empreinte du fichier invalide.' using errcode = 'GF130'; end if;
  if coalesce(p_partage, false) and p_bail is null then raise exception 'Pour partager un document avec le locataire, rattachez-le à sa location.' using errcode = 'GF130'; end if;
  if length(coalesce(p_base64, '')) > 2900000 then raise exception 'Ce document dépasse 2 Mo. Seuls les PDF légers sont acceptés : compressez-le avant de le déposer.' using errcode = 'GF130'; end if;
  begin v_octets := decode(coalesce(p_base64, ''), 'base64'); exception when others then raise exception 'Ce fichier est illisible.' using errcode = 'GF130'; end;
  if p_bail is not null and not exists (select 1 from public.baux where id = p_bail and organisation_id = p_org) then raise exception 'Cette location n''existe pas dans votre compte.' using errcode = 'GF130'; end if;
  if p_lot is not null and not exists (select 1 from public.lots where id = p_lot and organisation_id = p_org) then raise exception 'Ce logement n''existe pas dans votre compte.' using errcode = 'GF130'; end if;
  return private.deposer_document(p_org, p_nom, p_categorie, p_bail, p_lot, v_octets, p_empreinte, p_partage);
end $$;

-- Réception d'un message de Signabail ou de Constatio (clé de service seulement : le serveur a déjà vérifié la signature).
-- Réponses : recu, deja, refuse (définitifs) ; inconnu (aucun compte n'attend ce document : l'expéditeur réessaiera).
create function public.recevoir_document_liaison(p_message_id text, p_source text, p_type text, p_email text, p_compte text, p_nom text,
  p_adresse text, p_cp text, p_locataires jsonb, p_base64 text, p_empreinte text, p_refus text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid; v_partage boolean; v_lot uuid; v_bail uuid; v_n integer; v_octets bytea; v_doc uuid; v_motif text; v_lieu text;
  v_nom text := left(btrim(coalesce(p_nom, 'Document')), 200); v_cat text := case p_type when 'bail.signe' then 'bail' else 'etat_des_lieux' end;
begin
  if p_source not in ('signabail', 'constatio') or p_type not in ('bail.signe', 'edl.termine') or length(coalesce(p_message_id, '')) not between 1 and 200 then
    raise exception 'Message de liaison invalide.' using errcode = 'GF140';
  end if;
  -- Le compte : déjà relié (identifiant du compte de la source), ou même adresse e-mail que le titulaire. La liaison doit être activée.
  select o.id, r.partage_auto into v_org, v_partage
    from public.organisations o
    join public.reglages_liaison r on r.organisation_id = o.id and ((p_source = 'signabail' and r.signabail_actif) or (p_source = 'constatio' and r.constatio_actif))
   where (p_source = 'signabail' and o.signabail_compte_id = p_compte and p_compte is not null)
      or (p_source = 'constatio' and o.constatio_organisation_id = p_compte and p_compte is not null)
      or exists (select 1 from public.organisation_membres m join auth.users u on u.id = m.user_id
                  where m.organisation_id = o.id and m.role = 'proprietaire' and lower(u.email) = lower(btrim(coalesce(p_email, ''))) and nullif(btrim(p_email), '') is not null)
   order by (case when (p_source = 'signabail' and o.signabail_compte_id = p_compte) or (p_source = 'constatio' and o.constatio_organisation_id = p_compte) then 0 else 1 end), o.created_at
   limit 1;
  if v_org is null then return jsonb_build_object('statut', 'inconnu'); end if;
  if exists (select 1 from public.liaison_documents where organisation_id = v_org and source = p_source and message_id = p_message_id) then
    return jsonb_build_object('statut', 'deja');
  end if;

  -- Première réception : le compte de la source est relié (jamais si un autre compte Quittancio le porte déjà).
  if p_compte is not null then
    if p_source = 'signabail' then update public.organisations set signabail_compte_id = p_compte where id = v_org and signabail_compte_id is null and not exists (select 1 from public.organisations where signabail_compte_id = p_compte);
    else update public.organisations set constatio_organisation_id = p_compte where id = v_org and constatio_organisation_id is null and not exists (select 1 from public.organisations where constatio_organisation_id = p_compte);
    end if;
  end if;

  -- Rattachement : le logement par son adresse, puis la location par le nom du locataire.
  select count(*), (array_agg(l.id))[1] into v_n, v_lot from public.lots l
   where l.organisation_id = v_org and not l.est_demo and private.norm_texte(l.adresse) = private.norm_texte(p_adresse) and private.norm_texte(l.adresse) <> ''
     and (nullif(btrim(p_cp), '') is null or l.code_postal = btrim(p_cp));
  if v_n <> 1 then v_lot := null; end if;
  if v_lot is not null then
    select count(*), (array_agg(b.id))[1] into v_n, v_bail from public.baux b
     where b.lot_id = v_lot and b.statut = 'actif' and not b.est_demo
       and exists (select 1 from public.bail_parties bp join public.locataires lo on lo.id = bp.locataire_id
                    where bp.bail_id = b.id and exists (select 1 from jsonb_array_elements(coalesce(p_locataires, '[]'::jsonb)) t
                                                         where private.norm_texte(t ->> 'nom') <> '' and private.norm_texte(t ->> 'nom') = private.norm_texte(lo.nom)));
    if v_n <> 1 then
      v_bail := null;
      -- Un état des lieux concerne le locataire en place : s'il n'y en a qu'un, c'est lui. Un bail neuf, lui, ne se rattache que par le nom.
      if p_type = 'edl.termine' then
        select count(*), (array_agg(b.id))[1] into v_n, v_bail from public.baux b where b.lot_id = v_lot and b.statut = 'actif' and not b.est_demo;
        if v_n <> 1 then v_bail := null; end if;
      end if;
    end if;
  end if;
  v_lieu := case when v_bail is not null then 'location' when v_lot is not null then 'logement' else 'aucun' end;

  v_motif := p_refus;
  if v_motif is null then
    begin
      v_octets := decode(coalesce(p_base64, ''), 'base64');
      v_doc := private.deposer_document(v_org, v_nom, v_cat, v_bail, v_lot, v_octets, p_empreinte, coalesce(v_partage, false) and v_bail is not null);
    exception when sqlstate 'GF130' then v_motif := sqlerrm;
              when others then if sqlstate = '22023' or sqlstate = '22P02' then v_motif := 'Ce fichier est illisible.'; else raise; end if;
    end;
  end if;
  if v_motif is not null then
    insert into public.liaison_documents (organisation_id, source, message_id, type, nom, statut, motif, rattache_a) values (v_org, p_source, p_message_id, p_type, v_nom, 'refuse', left(v_motif, 400), v_lieu);
    return jsonb_build_object('statut', 'refuse', 'motif', left(v_motif, 400));
  end if;
  insert into public.liaison_documents (organisation_id, source, message_id, type, nom, statut, document_id, rattache_a) values (v_org, p_source, p_message_id, p_type, v_nom, 'recu', v_doc, v_lieu);
  return jsonb_build_object('statut', 'recu', 'document_id', v_doc, 'rattache_a', v_lieu);
end $$;

alter table public.reglages_liaison enable row level security;
alter table public.liaison_documents enable row level security;
revoke all on public.reglages_liaison, public.liaison_documents from anon, authenticated;
grant select on public.reglages_liaison, public.liaison_documents to authenticated;
grant all on public.reglages_liaison, public.liaison_documents to service_role;
create policy reglages_liaison_lecture on public.reglages_liaison for select to authenticated using (private.peut_lire(organisation_id));
create policy liaison_documents_lecture on public.liaison_documents for select to authenticated using (private.peut_lire(organisation_id));
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function public.espace_locataire(text), public.lire_document_locataire(text, uuid) to anon;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;
revoke execute on function public.relances_auto_a_faire(), public.enregistrer_relance_auto(uuid) from authenticated;
revoke execute on function public.connexions_a_synchroniser(uuid), public.noter_synchro(uuid, text, boolean), public.importer_operations_banque(uuid, jsonb) from authenticated;
revoke execute on function public.envois_auto_a_faire() from authenticated;
revoke execute on function public.recevoir_document_liaison(text, text, text, text, text, text, text, text, jsonb, text, text, text) from authenticated;
