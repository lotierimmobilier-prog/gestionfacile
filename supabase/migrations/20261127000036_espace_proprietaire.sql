-- =============================================================================
-- Espace en ligne du propriétaire (offre Pro Agence) : le mandant suit ses biens et ses comptes rendus de gestion.
-- -----------------------------------------------------------------------------
-- Même principe que l'espace du locataire : l'agence donne à chaque propriétaire un lien personnel, secret, qui n'existe en clair qu'à sa création
-- (seule son empreinte est gardée) et qui se révoque d'un clic. Sans compte ni mot de passe. Ce que le propriétaire voit : ses mandats, ses
-- logements (locataire en place, loyer, dernier loyer payé ou non) et ses comptes rendus de gestion validés, en PDF. Rien d'un autre propriétaire,
-- rien des honoraires d'un autre mandat, rien de la comptabilité de l'agence. Code : GF190.
-- =============================================================================
create table public.acces_proprietaires (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  proprietaire_id uuid not null references public.proprietaires (id) on delete cascade,
  jeton_empreinte text not null unique,
  revoque_le      timestamptz,
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);
create index acces_proprietaires_prop_idx on public.acces_proprietaires (proprietaire_id) where revoque_le is null;
alter table public.acces_proprietaires enable row level security;
revoke all on public.acces_proprietaires from anon, authenticated;
grant all on public.acces_proprietaires to service_role;

-- Crée le lien (rendu une seule fois). Un nouveau lien remplace le précédent.
create function public.creer_acces_proprietaire(p_proprietaire uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_jeton text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  select organisation_id into v_org from public.proprietaires where id = p_proprietaire;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if not private.offre_comprend(v_org, 'extranet_proprietaire') then raise exception 'L''espace du propriétaire fait partie de l''offre Pro Agence.' using errcode = 'GF004'; end if;
  update public.acces_proprietaires set revoque_le = now() where proprietaire_id = p_proprietaire and revoque_le is null;
  insert into public.acces_proprietaires (organisation_id, proprietaire_id, jeton_empreinte) values (v_org, p_proprietaire, private.empreinte(v_jeton));
  return v_jeton;
end $$;

create function public.revoquer_acces_proprietaire(p_proprietaire uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.proprietaires where id = p_proprietaire;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  update public.acces_proprietaires set revoque_le = now() where proprietaire_id = p_proprietaire and revoque_le is null;
end $$;

-- Quels propriétaires de ce compte ont un lien actif (pour l'écran des mandats ; jamais l'empreinte).
create function public.proprietaires_avec_acces(p_org uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(proprietaire_id), '{}') from public.acces_proprietaires where organisation_id = p_org and revoque_le is null and private.peut_lire(p_org)
$$;

-- Ce que voit le propriétaire avec son lien.
create function public.espace_proprietaire(p_jeton text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_prop uuid; p public.proprietaires;
begin
  if length(coalesce(p_jeton, '')) < 48 then return null; end if;
  select proprietaire_id into v_prop from public.acces_proprietaires where jeton_empreinte = private.empreinte(p_jeton) and revoque_le is null;
  if v_prop is null then return null; end if;
  select * into p from public.proprietaires where id = v_prop;
  if not private.offre_comprend(p.organisation_id, 'extranet_proprietaire') then return null; end if;
  return jsonb_build_object(
    'agence', (select jsonb_build_object('nom', coalesce(m.raison_sociale, o.nom), 'adresse', coalesce(m.adresse, o.adresse), 'code_postal', coalesce(m.code_postal, o.code_postal),
                 'ville', coalesce(m.ville, o.ville), 'couleur', m.couleur, 'telephone', m.telephone, 'email', m.email_contact)
               from public.organisations o left join public.organisation_marque m on m.organisation_id = o.id where o.id = p.organisation_id),
    'proprietaire', trim(coalesce(p.civilite, '') || ' ' || p.prenom || ' ' || p.nom),
    'mandats', (select coalesce(jsonb_agg(jsonb_build_object('numero', md.numero, 'date_debut', md.date_debut, 'date_fin', md.date_fin, 'taux_honoraires', md.taux_honoraires,
        'logements', (select coalesce(jsonb_agg(jsonb_build_object('designation', l.designation, 'adresse', l.adresse, 'code_postal', l.code_postal, 'ville', l.ville,
            'locataire', (select string_agg(trim(lo.prenom || ' ' || lo.nom), ' et ') from public.baux b join public.bail_parties bp on bp.bail_id = b.id join public.locataires lo on lo.id = bp.locataire_id
                           where b.lot_id = l.id and b.statut = 'actif'),
            'loyer_cents', (select b.loyer_cents from public.baux b where b.lot_id = l.id and b.statut = 'actif' limit 1),
            'charges_cents', (select b.charges_cents from public.baux b where b.lot_id = l.id and b.statut = 'actif' limit 1),
            'dernier_loyer', (select jsonb_build_object('periode_debut', e.periode_debut, 'statut', e.statut, 'reste_cents', e.reste_cents, 'en_retard', e.en_retard)
                               from public.echeances_etat e join public.baux b on b.id = e.bail_id
                              where b.lot_id = l.id and b.statut = 'actif' and e.nature = 'loyer' and e.periode_debut <= current_date order by e.periode_debut desc limit 1)
          ) order by l.designation), '[]'::jsonb) from public.lots l where l.mandat_id = md.id and not l.est_demo)
      ) order by md.numero), '[]'::jsonb) from public.mandats md where md.proprietaire_id = v_prop),
    'crg', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'numero', c.numero, 'mandat_numero', md.numero, 'periode_debut', c.periode_debut, 'periode_fin', c.periode_fin,
        'encaisse_cents', c.encaisse_cents, 'honoraires_ht_cents', c.honoraires_ht_cents, 'tva_cents', c.tva_cents, 'depenses_cents', c.depenses_cents, 'net_cents', c.net_cents,
        'reversement_cents', c.reversement_cents) order by c.periode_fin desc, c.numero desc), '[]'::jsonb)
      from (select * from public.crg where statut = 'valide' and mandat_id in (select id from public.mandats where proprietaire_id = v_prop) order by periode_fin desc, numero desc limit 36) c
      join public.mandats md on md.id = c.mandat_id));
end $$;

-- Un compte rendu de gestion du propriétaire, avec de quoi fabriquer son PDF. Rend null pour un compte rendu qui n'est pas le sien.
create function public.crg_proprietaire(p_jeton text, p_crg uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_prop uuid; c public.crg; md public.mandats; p public.proprietaires;
begin
  if length(coalesce(p_jeton, '')) < 48 then return null; end if;
  select proprietaire_id into v_prop from public.acces_proprietaires where jeton_empreinte = private.empreinte(p_jeton) and revoque_le is null;
  if v_prop is null then return null; end if;
  select * into c from public.crg where id = p_crg and statut = 'valide';
  if c.id is null then return null; end if;
  select * into md from public.mandats where id = c.mandat_id and proprietaire_id = v_prop;
  if md.id is null or not private.offre_comprend(c.organisation_id, 'extranet_proprietaire') then return null; end if;
  select * into p from public.proprietaires where id = v_prop;
  return jsonb_build_object('crg', to_jsonb(c), 'mandat_numero', md.numero,
    'proprietaire', jsonb_build_object('civilite', p.civilite, 'prenom', p.prenom, 'nom', p.nom, 'adresse', p.adresse, 'code_postal', p.code_postal, 'ville', p.ville),
    'agence', (select jsonb_build_object('nom', coalesce(m.raison_sociale, o.nom), 'adresse', coalesce(m.adresse, o.adresse), 'code_postal', coalesce(m.code_postal, o.code_postal), 'ville', coalesce(m.ville, o.ville),
                 'couleur', m.couleur, 'logo_type', m.logo_type, 'logo_base64', m.logo_base64)
               from public.organisations o left join public.organisation_marque m on m.organisation_id = o.id where o.id = c.organisation_id));
end $$;

revoke execute on function public.creer_acces_proprietaire(uuid), public.revoquer_acces_proprietaire(uuid), public.proprietaires_avec_acces(uuid),
  public.espace_proprietaire(text), public.crg_proprietaire(text, uuid) from public, anon, authenticated;
grant execute on function public.creer_acces_proprietaire(uuid), public.revoquer_acces_proprietaire(uuid), public.proprietaires_avec_acces(uuid) to authenticated, service_role;
grant execute on function public.espace_proprietaire(text), public.crg_proprietaire(text, uuid) to anon, authenticated, service_role;
