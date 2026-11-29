-- =============================================================================
-- Synchronisation bancaire automatique (open banking, DSP2).
-- -----------------------------------------------------------------------------
-- Le bailleur autorise la lecture de son compte auprès de sa banque (consentement DSP2,
-- 90 jours, à renouveler). Un agrégateur agréé (Enable Banking, comme dans Collab) fournit
-- les opérations ; elles arrivent dans la même table que l'import d'un relevé
-- (releves_lignes), avec le même dédoublonnage, et se rapprochent de la même façon :
-- rien ne s'enregistre sans validation du bailleur.
-- Réservé aux offres qui comprennent « synchro_bancaire » (Plus et Pro) : l'agrégateur se
-- facture au volume, l'offre payante le couvre. Sans identifiants de l'agrégateur sur le
-- serveur, la fonction n'est pas proposée. Code : GF110.
-- Le serveur d'application lit les comptes et importe les opérations avec la clé de service ;
-- le navigateur ne voit jamais le jeton de consentement.
-- =============================================================================

create table public.connexions_bancaires (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null references public.organisations (id) on delete cascade,
  banque           text not null check (length(banque) between 1 and 120),
  pays             text not null default 'FR' check (pays ~ '^[A-Z]{2}$'),
  statut           text not null default 'en_attente' check (statut in ('en_attente', 'active', 'expiree', 'revoquee')),
  jeton            text,                         -- « state » du consentement en cours ; effacé au retour de la banque
  demandee_le      timestamptz not null default now(),
  valide_jusqu_au  timestamptz not null,
  comptes          jsonb not null default '[]',  -- [{ uid, nom, iban_fin }]
  derniere_synchro timestamptz,
  derniere_erreur  text check (length(derniere_erreur) <= 300),
  created_by       uuid default auth.uid(),
  created_at       timestamptz not null default now()
);
create index connexions_bancaires_org_idx on public.connexions_bancaires (organisation_id, statut);
create unique index connexions_bancaires_jeton_idx on public.connexions_bancaires (jeton) where jeton is not null;
create trigger connexions_bancaires_journal after insert or update on public.connexions_bancaires for each row execute function private.journaliser();

-- Ce que le navigateur voit : tout sauf le jeton.
create view public.connexions_bancaires_visibles with (security_invoker = false) as
  select id, organisation_id, banque, pays, statut, demandee_le, valide_jusqu_au, comptes, derniere_synchro, derniere_erreur
    from public.connexions_bancaires where private.peut_lire(organisation_id);

-- Le même import que celui d'un fichier, pour que les deux sources partagent le dédoublonnage.
alter table public.releves_bancaires drop constraint releves_bancaires_format_check;
alter table public.releves_bancaires add constraint releves_bancaires_format_check check (format in ('csv', 'ofx', 'camt', 'qif', 'banque'));

create function private.importer_lignes(p_org uuid, p_nom text, p_format text, p_lignes jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_releve uuid; v_total integer; v_importees integer;
begin
  if jsonb_typeof(p_lignes) is distinct from 'array' then raise exception 'Le relevé est illisible.' using errcode = 'GF100'; end if;
  v_total := jsonb_array_length(p_lignes);
  if v_total = 0 then raise exception 'Ce relevé ne contient aucune entrée d''argent.' using errcode = 'GF100'; end if;
  if v_total > 5000 then raise exception 'Ce relevé contient plus de 5 000 entrées d''argent : importez une période plus courte.' using errcode = 'GF100'; end if;
  if p_format not in ('csv', 'ofx', 'camt', 'qif', 'banque') then raise exception 'Format de relevé inconnu.' using errcode = 'GF100'; end if;
  insert into public.releves_bancaires (organisation_id, nom_fichier, format, nb_importees, nb_doublons)
  values (p_org, left(btrim(coalesce(p_nom, 'relevé')), 200), p_format, 0, 0) returning id into v_releve;
  with brut as (
    select (x ->> 'date')::date as d, left(btrim(coalesce(x ->> 'libelle', '')), 400) as l, (x ->> 'montant_cents')::integer as m, n
      from jsonb_array_elements(p_lignes) with ordinality as e(x, n)
  ), rang as (
    select d, l, m, row_number() over (partition by d, m, lower(l) order by n) as k from brut
  ), ins as (
    insert into public.releves_lignes (organisation_id, releve_id, date_operation, libelle, montant_cents, empreinte)
    select p_org, v_releve, d, l, m, md5(d::text || '|' || m || '|' || lower(l) || '|' || k) from rang where m > 0
    on conflict (organisation_id, empreinte) do nothing returning 1
  )
  select count(*) into v_importees from ins;
  update public.releves_bancaires set nb_importees = v_importees, nb_doublons = v_total - v_importees where id = v_releve;
  return jsonb_build_object('releve_id', v_releve, 'importees', v_importees, 'doublons', v_total - v_importees);
end $$;

create or replace function public.importer_releve(p_org uuid, p_nom text, p_format text, p_lignes jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if p_format = 'banque' then raise exception 'Format de relevé inconnu.' using errcode = 'GF100'; end if;
  return private.importer_lignes(p_org, p_nom, p_format, p_lignes);
end $$;

-- L'utilisateur peut-il gérer ce compte ? (le serveur le vérifie avant d'agir avec sa clé de service)
create function public.peut_gerer_org(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$ select private.peut_gerer(p_org) $$;

-- Démarrer un consentement ----------------------------------------------------------------------
create function public.demarrer_connexion_bancaire(p_org uuid, p_banque text, p_pays text, p_jeton text, p_valide_jusqu timestamptz) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  perform private.exiger_fonctionnalite(p_org, 'synchro_bancaire');
  if length(btrim(coalesce(p_banque, ''))) not between 1 and 120 then raise exception 'Choisissez votre banque.' using errcode = 'GF110'; end if;
  if length(coalesce(p_jeton, '')) < 20 then raise exception 'Jeton de consentement invalide.' using errcode = 'GF110'; end if;
  if p_valide_jusqu <= now() or p_valide_jusqu > now() + interval '181 days' then raise exception 'Durée de consentement invalide.' using errcode = 'GF110'; end if;
  if (select count(*) from public.connexions_bancaires where organisation_id = p_org and statut = 'active') >= 5 then
    raise exception 'Cinq banques sont déjà connectées : déconnectez-en une avant d''en ajouter.' using errcode = 'GF110';
  end if;
  -- Les consentements abandonnés (jamais revenus de la banque) sont effacés.
  delete from public.connexions_bancaires where organisation_id = p_org and statut = 'en_attente' and demandee_le < now() - interval '30 minutes';
  insert into public.connexions_bancaires (organisation_id, banque, pays, jeton, valide_jusqu_au)
  values (p_org, btrim(p_banque), upper(coalesce(nullif(p_pays, ''), 'FR')), p_jeton, p_valide_jusqu) returning id into v_id;
  return v_id;
end $$;

-- Retour de la banque : le jeton relie la réponse à CE compte, une seule fois, dans la demi-heure.
create function public.finaliser_connexion_bancaire(p_jeton text, p_comptes jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c public.connexions_bancaires;
begin
  select * into c from public.connexions_bancaires where jeton = p_jeton and statut = 'en_attente' for update;
  if c.id is null or c.demandee_le < now() - interval '30 minutes' then
    raise exception 'Ce lien de retour n''est plus valable. Reprenez la connexion depuis le début.' using errcode = 'GF110';
  end if;
  if not private.peut_gerer(c.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if jsonb_typeof(p_comptes) is distinct from 'array' or jsonb_array_length(p_comptes) = 0 then
    raise exception 'Votre banque n''a donné accès à aucun compte.' using errcode = 'GF110';
  end if;
  update public.connexions_bancaires set statut = 'active', jeton = null, comptes = p_comptes, derniere_erreur = null where id = c.id;
  return c.id;
end $$;

create function public.deconnecter_banque(p_connexion uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.connexions_bancaires;
begin
  select * into c from public.connexions_bancaires where id = p_connexion for update;
  if c.id is null or not private.peut_gerer(c.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  update public.connexions_bancaires set statut = 'revoquee', jeton = null where id = p_connexion;
end $$;

-- Passage du serveur (clé de service seulement) ---------------------------------------------------
create function public.connexions_a_synchroniser(p_org uuid default null) returns table (id uuid, organisation_id uuid, banque text, comptes jsonb, derniere_synchro timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  -- Un consentement échu passe en « expirée » : il faut en redemander un à la banque.
  update public.connexions_bancaires set statut = 'expiree' where statut = 'active' and valide_jusqu_au < now();
  return query select c.id, c.organisation_id, c.banque, c.comptes, c.derniere_synchro from public.connexions_bancaires c
    where c.statut = 'active' and (p_org is null or c.organisation_id = p_org) and private.offre_comprend(c.organisation_id, 'synchro_bancaire');
end $$;

create function public.noter_synchro(p_connexion uuid, p_erreur text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.connexions_bancaires set derniere_synchro = case when p_erreur is null then now() else derniere_synchro end,
         derniere_erreur = left(p_erreur, 300) where id = p_connexion;
end $$;

create function public.importer_operations_banque(p_connexion uuid, p_lignes jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.connexions_bancaires;
begin
  select * into c from public.connexions_bancaires where id = p_connexion and statut = 'active';
  if c.id is null then raise exception 'Connexion bancaire inactive.' using errcode = 'GF110'; end if;
  if jsonb_typeof(p_lignes) = 'array' and jsonb_array_length(p_lignes) = 0 then return jsonb_build_object('importees', 0, 'doublons', 0); end if;
  return private.importer_lignes(c.organisation_id, 'Synchronisation ' || c.banque, 'banque', p_lignes);
end $$;

-- Le même virement lu par deux sources (fichier puis banque) ne se rapproche pas deux fois -------
create or replace function public.rapprocher_ligne(p_ligne uuid, p_bail uuid, p_forcer boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare l public.releves_lignes; b public.baux; v_paiement uuid; s public.paiements; v_autre boolean;
begin
  select * into l from public.releves_lignes where id = p_ligne for update;
  if l.id is null or not private.peut_gerer(l.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if l.statut <> 'a_traiter' then raise exception 'Cette entrée est déjà traitée.' using errcode = 'GF100'; end if;
  select * into b from public.baux where id = p_bail;
  if b.id is null or b.organisation_id <> l.organisation_id then raise exception 'Cette location n''existe pas dans votre compte.' using errcode = 'GF100'; end if;
  if not coalesce(p_forcer, false) then
    s := private.paiement_semblable(p_bail, l.montant_cents, l.date_operation);
    if s.id is not null then
      raise exception 'Doublon probable : un paiement de % a déjà été saisi le % pour cette location, sans relevé. S''il s''agit du même virement, ignorez cette entrée du relevé ; sinon, cochez « C''est un autre paiement » et rapprochez-la.',
        replace(to_char(s.montant_cents / 100.0, 'FM9999990.00'), '.', ',') || ' €', to_char(s.date_paiement, 'DD/MM/YYYY') using errcode = 'GF100';
    end if;
    -- Même somme, même location, à trois jours près, déjà rapprochée depuis un AUTRE relevé : le même virement lu deux fois.
    select exists (select 1 from public.releves_lignes r where r.id <> l.id and r.releve_id <> l.releve_id and r.statut = 'rapproche' and r.bail_id = p_bail
                     and r.montant_cents = l.montant_cents and abs(r.date_operation - l.date_operation) <= 3) into v_autre;
    if v_autre then
      raise exception 'Doublon probable : une entrée de même somme et de même date est déjà rapprochée pour cette location, depuis un autre relevé. S''il s''agit du même virement, ignorez cette entrée ; sinon, cochez « C''est un autre paiement » et rapprochez-la.' using errcode = 'GF100';
    end if;
  end if;
  v_paiement := public.enregistrer_paiement(p_bail, l.montant_cents, least(l.date_operation, current_date), 'virement', 'locataire',
                                            'Relevé bancaire : ' || left(l.libelle, 120));
  update public.releves_lignes set statut = 'rapproche', bail_id = p_bail, paiement_id = v_paiement, traite_par = (select auth.uid()), traite_le = now() where id = p_ligne;
  return v_paiement;
end $$;

alter table public.connexions_bancaires enable row level security;
revoke all on public.connexions_bancaires, public.connexions_bancaires_visibles from anon, authenticated;
grant select on public.connexions_bancaires_visibles to authenticated;
grant all on public.connexions_bancaires to service_role;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function public.espace_locataire(text) to anon;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;
revoke execute on function public.relances_auto_a_faire(), public.enregistrer_relance_auto(uuid) from authenticated;
-- Réservé au passage du serveur.
revoke execute on function public.connexions_a_synchroniser(uuid), public.noter_synchro(uuid, text), public.importer_operations_banque(uuid, jsonb) from authenticated;
