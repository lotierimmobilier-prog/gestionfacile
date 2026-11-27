-- =============================================================================
-- Édition Pro — coordonnées bancaires, mandats de prélèvement, ordres SEPA.
-- -----------------------------------------------------------------------------
-- Les IBAN sont chiffrés par le serveur d'application (AES-256-GCM) avant
-- d'arriver ici : la base ne voit jamais un IBAN en clair, et la clé n'y est
-- pas. Les colonnes chiffrées ne se lisent pas depuis le navigateur ; seule la
-- fonction donnees_ordre les rend, à l'équipe de gestion, pour produire le
-- fichier XML (pain.008 pour les prélèvements, pain.001 pour les virements).
-- Un ordre « généré » n'a rien comptabilisé : les paiements ne sont
-- enregistrés qu'une fois les prélèvements exécutés par la banque.
-- Code : GF050.
-- =============================================================================

create table public.coordonnees_bancaires (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  titulaire       text not null,
  iban_chiffre    text not null,
  iban_fin        text not null,      -- quatre derniers caractères, pour l'affichage
  ics             text,               -- identifiant créancier SEPA, nécessaire aux prélèvements
  updated_at      timestamptz not null default now()
);
create table public.mandats_sepa (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  bail_id         uuid not null references public.baux (id) on delete cascade,
  rum             text not null,      -- référence unique du mandat
  date_signature  date not null,
  titulaire       text not null,
  iban_chiffre    text not null,
  iban_fin        text not null,
  statut          text not null default 'actif' check (statut in ('actif', 'revoque')),
  created_at      timestamptz not null default now(),
  unique (organisation_id, rum)
);
create unique index mandats_sepa_un_actif on public.mandats_sepa (bail_id) where statut = 'actif';
alter table public.proprietaires add column iban_chiffre text, add column iban_fin text;

create table public.ordres_sepa (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  type            text not null check (type in ('prelevement', 'virement')),
  numero          integer not null,
  date_execution  date not null,
  nb              integer not null,
  total_cents     bigint not null,
  statut          text not null default 'genere' check (statut in ('genere', 'comptabilise', 'annule')),
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now(),
  unique (organisation_id, numero)
);
create table public.ordres_sepa_lignes (
  id              uuid primary key default gen_random_uuid(),
  ordre_id        uuid not null references public.ordres_sepa (id) on delete cascade,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  bail_id         uuid references public.baux (id),
  mandat_sepa_id  uuid references public.mandats_sepa (id),
  crg_id          uuid references public.crg (id),
  montant_cents   integer not null check (montant_cents > 0),
  libelle         text not null,
  paiement_id     uuid references public.paiements (id)
);
create trigger ordres_sepa_journal after insert or update or delete on public.ordres_sepa for each row execute function private.journaliser();

-- Ce que l'écran peut montrer : jamais la colonne chiffrée.
create view public.coordonnees_bancaires_visibles with (security_invoker = false) as
  select organisation_id, titulaire, iban_fin, ics from public.coordonnees_bancaires where private.peut_lire(organisation_id);
create view public.mandats_sepa_visibles with (security_invoker = false) as
  select id, organisation_id, bail_id, rum, date_signature, titulaire, iban_fin, statut, created_at
    from public.mandats_sepa where private.peut_lire(organisation_id);

create function public.enregistrer_coordonnees_bancaires(p_org uuid, p_titulaire text, p_iban_chiffre text, p_iban_fin text, p_ics text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.est_proprietaire(p_org) then raise exception 'Seul le propriétaire du compte règle les coordonnées bancaires.' using errcode = '42501'; end if;
  perform private.exiger_fonctionnalite(p_org, 'sepa');
  insert into public.coordonnees_bancaires (organisation_id, titulaire, iban_chiffre, iban_fin, ics)
  values (p_org, trim(p_titulaire), p_iban_chiffre, p_iban_fin, nullif(upper(replace(trim(p_ics), ' ', '')), ''))
  on conflict (organisation_id) do update set titulaire = excluded.titulaire, iban_chiffre = excluded.iban_chiffre,
     iban_fin = excluded.iban_fin, ics = excluded.ics, updated_at = now();
end $$;

create function public.enregistrer_mandat_sepa(p_bail uuid, p_titulaire text, p_iban_chiffre text, p_iban_fin text, p_date_signature date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_id uuid;
begin
  select organisation_id into v_org from public.baux where id = p_bail;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  perform private.exiger_fonctionnalite(v_org, 'sepa');
  if p_date_signature is null or p_date_signature > current_date then
    raise exception 'La date de signature du mandat de prélèvement ne peut pas être dans le futur.' using errcode = 'GF050';
  end if;
  update public.mandats_sepa set statut = 'revoque' where bail_id = p_bail and statut = 'actif';
  insert into public.mandats_sepa (organisation_id, bail_id, rum, date_signature, titulaire, iban_chiffre, iban_fin)
  values (v_org, p_bail, 'QT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)), p_date_signature, trim(p_titulaire), p_iban_chiffre, p_iban_fin)
  returning id into v_id;
  return v_id;
end $$;

create function public.enregistrer_iban_proprietaire(p_proprietaire uuid, p_iban_chiffre text, p_iban_fin text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.proprietaires where id = p_proprietaire;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  update public.proprietaires set iban_chiffre = p_iban_chiffre, iban_fin = p_iban_fin where id = p_proprietaire;
end $$;

create function private.nouvel_ordre(p_org uuid, p_type text, p_date date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_numero integer;
begin
  perform private.exiger_fonctionnalite(p_org, 'sepa');
  if not exists (select 1 from public.coordonnees_bancaires where organisation_id = p_org and (p_type = 'virement' or ics is not null)) then
    raise exception '%', case when p_type = 'virement' then 'Renseignez d''abord le compte bancaire de l''agence.'
                             else 'Renseignez d''abord le compte bancaire de l''agence et son identifiant créancier SEPA (ICS).' end using errcode = 'GF050';
  end if;
  if exists (select 1 from public.ordres_sepa where organisation_id = p_org and type = p_type and statut = 'genere') then
    raise exception 'Un ordre de ce type attend déjà : comptabilisez-le ou annulez-le avant d''en préparer un autre.' using errcode = 'GF050';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_org::text, 46));
  select coalesce(max(numero), 0) + 1 into v_numero from public.ordres_sepa where organisation_id = p_org;
  insert into public.ordres_sepa (organisation_id, type, numero, date_execution, nb, total_cents, created_by)
  values (p_org, p_type, v_numero, p_date, 0, 0, (select auth.uid())) returning id into v_id;
  return v_id;
end $$;

create function private.clore_ordre(p_ordre uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.ordres_sepa o set nb = s.nb, total_cents = s.total
    from (select count(*)::integer nb, coalesce(sum(montant_cents), 0) total from public.ordres_sepa_lignes where ordre_id = p_ordre) s
   where o.id = p_ordre;
  if (select nb from public.ordres_sepa where id = p_ordre) = 0 then
    raise exception 'Rien à transmettre : aucune opération ne remplit les conditions.' using errcode = 'GF050';
  end if;
end $$;

-- Prélèvements : pour chaque bail muni d'un mandat actif, ce qui reste dû à la date d'exécution.
create function public.creer_ordre_prelevements(p_org uuid, p_date date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  v_id := private.nouvel_ordre(p_org, 'prelevement', p_date);
  insert into public.ordres_sepa_lignes (ordre_id, organisation_id, bail_id, mandat_sepa_id, montant_cents, libelle)
  select v_id, p_org, m.bail_id, m.id, d.reste, 'Loyer, échéances au ' || to_char(p_date, 'DD/MM/YYYY')
    from public.mandats_sepa m
    join lateral (select sum(e.reste_cents)::integer as reste from public.echeances_etat e
                   where e.bail_id = m.bail_id and e.date_echeance <= p_date and e.reste_cents > 100) d on d.reste > 0
   where m.organisation_id = p_org and m.statut = 'actif';
  perform private.clore_ordre(v_id);
  return v_id;
end $$;

-- Virements : les reversements des comptes rendus validés, pas encore virés.
create function public.creer_ordre_virements(p_org uuid, p_date date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.peut_comptabiliser(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  v_id := private.nouvel_ordre(p_org, 'virement', p_date);
  insert into public.ordres_sepa_lignes (ordre_id, organisation_id, crg_id, montant_cents, libelle)
  select v_id, p_org, c.id, c.reversement_cents, 'CRG n° ' || c.numero
    from public.crg c join public.mandats ma on ma.id = c.mandat_id join public.proprietaires p on p.id = ma.proprietaire_id
   where c.organisation_id = p_org and c.statut = 'valide' and c.reversement_cents > 0 and p.iban_chiffre is not null
     and not exists (select 1 from public.ordres_sepa_lignes l join public.ordres_sepa o on o.id = l.ordre_id
                      where l.crg_id = c.id and o.statut <> 'annule');
  perform private.clore_ordre(v_id);
  return v_id;
end $$;

create function public.comptabiliser_ordre(p_ordre uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.ordres_sepa; l record;
begin
  select * into o from public.ordres_sepa where id = p_ordre for update;
  if o.id is null or not private.peut_gerer(o.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if o.statut <> 'genere' then raise exception 'Cet ordre est déjà comptabilisé ou annulé.' using errcode = 'GF050'; end if;
  if o.type = 'prelevement' then
    if o.date_execution > current_date then
      raise exception 'Les prélèvements ne se comptabilisent qu''à partir de leur date d''exécution.' using errcode = 'GF050';
    end if;
    for l in select * from public.ordres_sepa_lignes where ordre_id = p_ordre loop
      update public.ordres_sepa_lignes
         set paiement_id = public.enregistrer_paiement(l.bail_id, l.montant_cents, o.date_execution, 'prelevement', 'locataire', 'Ordre de prélèvement n° ' || o.numero)
       where id = l.id;
    end loop;
  end if;
  -- Virements : l'écriture de reversement a été passée à la validation du compte rendu.
  update public.ordres_sepa set statut = 'comptabilise' where id = p_ordre;
end $$;

create function public.annuler_ordre(p_ordre uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.ordres_sepa;
begin
  select * into o from public.ordres_sepa where id = p_ordre for update;
  if o.id is null or not private.peut_gerer(o.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if o.statut <> 'genere' then raise exception 'Seul un ordre en attente s''annule.' using errcode = 'GF050'; end if;
  update public.ordres_sepa set statut = 'annule' where id = p_ordre;
end $$;

-- Tout ce qu'il faut pour écrire le fichier XML, IBAN chiffrés compris : équipe de gestion seulement.
create function public.donnees_ordre(p_ordre uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o public.ordres_sepa;
begin
  select * into o from public.ordres_sepa where id = p_ordre;
  if o.id is null or not private.peut_gerer(o.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'ordre', to_jsonb(o),
    'compte', (select jsonb_build_object('titulaire', titulaire, 'iban_chiffre', iban_chiffre, 'ics', ics) from public.coordonnees_bancaires where organisation_id = o.organisation_id),
    'lignes', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'montant_cents', l.montant_cents, 'libelle', l.libelle,
        'nom', coalesce(m.titulaire, trim(coalesce(p.prenom, '') || ' ' || p.nom)), 'iban_chiffre', coalesce(m.iban_chiffre, p.iban_chiffre),
        'rum', m.rum, 'date_signature', m.date_signature) order by l.id), '[]'::jsonb)
      from public.ordres_sepa_lignes l
      left join public.mandats_sepa m on m.id = l.mandat_sepa_id
      left join public.crg c on c.id = l.crg_id left join public.mandats ma on ma.id = c.mandat_id left join public.proprietaires p on p.id = ma.proprietaire_id
     where l.ordre_id = p_ordre));
end $$;

-- Un compte rendu dont le reversement est parti en virement ne s'annule plus.
create or replace function public.annuler_crg(p_crg uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.crg;
begin
  select * into c from public.crg where id = p_crg for update;
  if c.id is null or not private.peut_comptabiliser(c.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if c.statut <> 'valide' then raise exception 'Ce compte rendu est déjà annulé.' using errcode = 'GF041'; end if;
  if exists (select 1 from public.crg where mandat_id = c.mandat_id and statut = 'valide' and periode_debut > c.periode_fin) then
    raise exception 'Un compte rendu plus récent existe pour ce mandat : annulez-le d''abord.' using errcode = 'GF041';
  end if;
  if exists (select 1 from public.ordres_sepa_lignes l join public.ordres_sepa o on o.id = l.ordre_id where l.crg_id = p_crg and o.statut <> 'annule') then
    raise exception 'Le reversement de ce compte rendu figure dans un ordre de virement : annulez d''abord l''ordre, s''il n''est pas parti.' using errcode = 'GF041';
  end if;
  if c.ecriture_honoraires is not null then perform private.contrepasser_systeme(c.ecriture_honoraires, current_date, 'Annulation du CRG n° ' || c.numero); end if;
  if c.ecriture_reversement is not null then perform private.contrepasser_systeme(c.ecriture_reversement, current_date, 'Annulation du CRG n° ' || c.numero); end if;
  update public.crg set statut = 'annule' where id = p_crg;
end $$;

-- =============================================================================
-- Règles d'accès (RLS)
-- =============================================================================
alter table public.coordonnees_bancaires enable row level security;
alter table public.mandats_sepa          enable row level security;
alter table public.ordres_sepa           enable row level security;
alter table public.ordres_sepa_lignes    enable row level security;
revoke all on public.coordonnees_bancaires, public.mandats_sepa, public.ordres_sepa, public.ordres_sepa_lignes,
              public.coordonnees_bancaires_visibles, public.mandats_sepa_visibles from anon, authenticated;
-- Les tables qui portent un IBAN chiffré ne se lisent pas du navigateur : seulement leurs vues.
grant select on public.coordonnees_bancaires_visibles, public.mandats_sepa_visibles, public.ordres_sepa, public.ordres_sepa_lignes to authenticated;
revoke select (iban_chiffre) on public.proprietaires from authenticated;
revoke select, update on public.proprietaires from authenticated;
grant update (civilite, prenom, nom, email, telephone, adresse, code_postal, ville) on public.proprietaires to authenticated;
grant select (id, organisation_id, civilite, prenom, nom, email, telephone, adresse, code_postal, ville, iban_fin, created_at, updated_at) on public.proprietaires to authenticated;
grant all on public.coordonnees_bancaires, public.mandats_sepa, public.ordres_sepa, public.ordres_sepa_lignes to service_role;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;

create policy ordres_lecture on public.ordres_sepa for select to authenticated using (private.peut_lire(organisation_id));
create policy ordres_lignes_lecture on public.ordres_sepa_lignes for select to authenticated using (private.peut_lire(organisation_id));
