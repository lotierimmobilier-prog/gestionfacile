-- =============================================================================
-- Liaison authentifiée avec Signabail et Constatio : le titulaire RELIE son compte avant tout transfert.
-- -----------------------------------------------------------------------------
-- 1. Dans Quittancio (Paramètres), le titulaire demande un code de liaison à usage unique (valable 15 minutes, affiché une seule fois).
-- 2. Il le saisit dans Signabail ou dans Constatio. Le service appelle Quittancio (message signé avec le secret du partenaire) avec ce code et l'identifiant
--    de son compte : la liaison n'est faite que si le code est valable. Une personne qui n'a pas accès aux DEUX comptes ne peut donc pas relier.
-- 3. Ensuite, seuls les messages portant l'identifiant du compte relié sont acceptés. L'adresse e-mail ne suffit plus à identifier un compte.
-- 4. Le titulaire peut délier à tout moment : les messages suivants sont refusés (« inconnu »). Les codes sont stockés hachés. Code : GF140.
-- =============================================================================
create table public.liaison_codes (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  source          text not null check (source in ('signabail', 'constatio')),
  code_hash       text not null unique,
  expire_le       timestamptz not null,
  utilise_le      timestamptz,
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);
alter table public.liaison_codes enable row level security;
revoke all on public.liaison_codes from anon, authenticated;
grant all on public.liaison_codes to service_role;

-- Le titulaire demande un code pour relier SON compte à une source. Le code (lettres et chiffres lisibles) n'est rendu qu'ici, jamais relisible.
create function public.creer_code_liaison(p_org uuid, p_source text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_code text;
begin
  if not private.est_proprietaire(p_org) then raise exception 'Seul le titulaire du compte relie Signabail et Constatio.' using errcode = '42501'; end if;
  if p_source not in ('signabail', 'constatio') then raise exception 'Source inconnue.' using errcode = 'GF140'; end if;
  -- Un seul code valable à la fois par compte et par source.
  delete from public.liaison_codes where organisation_id = p_org and source = p_source and utilise_le is null;
  -- 10 caractères sans voyelles ni 0/1/I/O : lisibles et sans mot involontaire (≈ 41 bits).
  -- Octets aléatoires du générateur d'UUID (les octets 6 et 8 portent la version et sont écartés).
  select string_agg(substr('23456789BCDFGHJKLMNPQRSTVWXZ', 1 + (get_byte(b, i) % 28), 1), '' order by ord) into v_code
    from (select uuid_send(gen_random_uuid()) as b) x, unnest(array[0, 1, 2, 3, 4, 5, 9, 10, 11, 12]) with ordinality as t(i, ord);
  insert into public.liaison_codes (organisation_id, source, code_hash, expire_le)
  values (p_org, p_source, encode(sha256(convert_to(v_code, 'UTF8')), 'hex'), now() + interval '15 minutes');
  return substr(v_code, 1, 5) || '-' || substr(v_code, 6, 5);
end $$;

-- Appelée par le serveur quand une source présente un code (clé de service seulement : la signature du message a déjà été vérifiée).
-- Réponses : ok, refuse (code inconnu, expiré, déjà utilisé : on ne dit pas lequel), conflit (ce compte de la source est déjà relié à un autre compte Quittancio).
create function public.relier_compte_liaison(p_source text, p_code text, p_compte text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')); l public.liaison_codes; v_nom text;
begin
  if p_source not in ('signabail', 'constatio') or length(coalesce(p_compte, '')) not between 1 and 200 or length(v_code) <> 10 then return jsonb_build_object('statut', 'refuse'); end if;
  select * into l from public.liaison_codes where code_hash = encode(sha256(convert_to(v_code, 'UTF8')), 'hex') and source = p_source and utilise_le is null and expire_le > now() for update;
  if l.id is null then return jsonb_build_object('statut', 'refuse'); end if;
  if exists (select 1 from public.organisations where id <> l.organisation_id and ((p_source = 'signabail' and signabail_compte_id = p_compte) or (p_source = 'constatio' and constatio_organisation_id = p_compte))) then
    return jsonb_build_object('statut', 'conflit');
  end if;
  update public.liaison_codes set utilise_le = now() where id = l.id;
  if p_source = 'signabail' then update public.organisations set signabail_compte_id = p_compte where id = l.organisation_id;
  else update public.organisations set constatio_organisation_id = p_compte where id = l.organisation_id; end if;
  -- La liaison est activée pour cette source ; les autres réglages restent tels quels.
  insert into public.reglages_liaison (organisation_id, signabail_actif, constatio_actif) values (l.organisation_id, p_source = 'signabail', p_source = 'constatio')
  on conflict (organisation_id) do update set signabail_actif = public.reglages_liaison.signabail_actif or (p_source = 'signabail'),
    constatio_actif = public.reglages_liaison.constatio_actif or (p_source = 'constatio'), updated_at = now();
  select nom into v_nom from public.organisations where id = l.organisation_id;
  return jsonb_build_object('statut', 'ok', 'compte', v_nom);
end $$;

-- Le titulaire délie : le compte de la source est oublié, la réception de cette source est coupée. Les documents déjà reçus restent.
create function public.delier_liaison(p_org uuid, p_source text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.est_proprietaire(p_org) then raise exception 'Seul le titulaire du compte relie Signabail et Constatio.' using errcode = '42501'; end if;
  if p_source = 'signabail' then
    update public.organisations set signabail_compte_id = null where id = p_org;
    update public.reglages_liaison set signabail_actif = false, updated_at = now() where organisation_id = p_org;
  elsif p_source = 'constatio' then
    update public.organisations set constatio_organisation_id = null where id = p_org;
    update public.reglages_liaison set constatio_actif = false, updated_at = now() where organisation_id = p_org;
  else raise exception 'Source inconnue.' using errcode = 'GF140'; end if;
  delete from public.liaison_codes where organisation_id = p_org and source = p_source;
end $$;

-- L'état de la liaison, pour la page Paramètres (jamais l'identifiant du compte de la source en clair : seulement qu'il est relié).
create function public.etat_liaison(p_org uuid) returns table (signabail_relie boolean, constatio_relie boolean)
language sql stable security definer set search_path = '' as $$
  select o.signabail_compte_id is not null, o.constatio_organisation_id is not null from public.organisations o where o.id = p_org and private.peut_lire(p_org)
$$;

revoke execute on function public.creer_code_liaison(uuid, text), public.relier_compte_liaison(text, text, text), public.delier_liaison(uuid, text), public.etat_liaison(uuid) from public, anon;
grant execute on function public.creer_code_liaison(uuid, text), public.delier_liaison(uuid, text), public.etat_liaison(uuid) to authenticated, service_role;
grant execute on function public.relier_compte_liaison(text, text, text) to service_role;

create or replace function public.recevoir_document_liaison(p_message_id text, p_source text, p_type text, p_email text, p_compte text, p_nom text,
  p_adresse text, p_cp text, p_locataires jsonb, p_base64 text, p_empreinte text, p_refus text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid; v_partage boolean; v_lot uuid; v_bail uuid; v_n integer; v_octets bytea; v_doc uuid; v_motif text; v_lieu text;
  v_nom text := left(btrim(coalesce(p_nom, 'Document')), 200); v_cat text := case p_type when 'bail.signe' then 'bail' else 'etat_des_lieux' end;
begin
  if p_source not in ('signabail', 'constatio') or p_type not in ('bail.signe', 'edl.termine') or length(coalesce(p_message_id, '')) not between 1 and 200 then
    raise exception 'Message de liaison invalide.' using errcode = 'GF140';
  end if;
  -- Le compte : celui qui a été RELIÉ par le titulaire (code de liaison saisi dans la source), et dont la liaison est activée. Plus de correspondance par adresse e-mail.
  select o.id, r.partage_auto into v_org, v_partage
    from public.organisations o
    join public.reglages_liaison r on r.organisation_id = o.id and ((p_source = 'signabail' and r.signabail_actif) or (p_source = 'constatio' and r.constatio_actif))
   where p_compte is not null and ((p_source = 'signabail' and o.signabail_compte_id = p_compte) or (p_source = 'constatio' and o.constatio_organisation_id = p_compte))
   limit 1;
  if v_org is null then return jsonb_build_object('statut', 'inconnu'); end if;
  if exists (select 1 from public.liaison_documents where organisation_id = v_org and source = p_source and message_id = p_message_id) then
    return jsonb_build_object('statut', 'deja');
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


revoke execute on function public.recevoir_document_liaison(text, text, text, text, text, text, text, text, jsonb, text, text, text) from authenticated;
