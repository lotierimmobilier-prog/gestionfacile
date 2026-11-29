-- =============================================================================
-- Rapprochement bancaire par import de relevé.
-- -----------------------------------------------------------------------------
-- Le bailleur télécharge son relevé sur le site de sa banque (CSV, OFX ou CAMT.053)
-- et le dépose ici. Le serveur lit le fichier ; la base ne reçoit que les entrées
-- d'argent (date, libellé, montant). Chaque entrée est ensuite rapprochée d'une
-- location : cela enregistre le paiement (et son écriture) comme une saisie à la
-- main, avec la ligne du relevé pour preuve. Aucune connexion à la banque.
-- Un même relevé importé deux fois, ou deux relevés qui se recouvrent, ne crée
-- pas de doublon (empreinte de la ligne). Une ligne rapprochée dont le paiement
-- est annulé redevient « à traiter ». Code : GF100.
-- =============================================================================

create table public.releves_bancaires (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  nom_fichier     text not null check (length(nom_fichier) between 1 and 200),
  format          text not null check (format in ('csv', 'ofx', 'camt')),
  nb_importees    integer not null,
  nb_doublons     integer not null,
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);
create trigger releves_bancaires_journal after insert on public.releves_bancaires for each row execute function private.journaliser();

create table public.releves_lignes (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  releve_id       uuid not null references public.releves_bancaires (id) on delete cascade,
  date_operation  date not null,
  libelle         text not null check (length(libelle) <= 400),
  montant_cents   integer not null check (montant_cents > 0),
  empreinte       text not null,
  statut          text not null default 'a_traiter' check (statut in ('a_traiter', 'rapproche', 'ignore')),
  bail_id         uuid references public.baux (id) on delete set null,
  paiement_id     uuid references public.paiements (id) on delete set null,
  traite_par      uuid,
  traite_le       timestamptz,
  created_at      timestamptz not null default now(),
  unique (organisation_id, empreinte)
);
create index releves_lignes_statut_idx on public.releves_lignes (organisation_id, statut, date_operation);
-- Seuls les changements d'état sont tracés : l'import d'un relevé de plusieurs milliers de lignes n'inonde pas le journal.
create trigger releves_lignes_journal after update on public.releves_lignes for each row execute function private.journaliser();

create function public.importer_releve(p_org uuid, p_nom text, p_format text, p_lignes jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_releve uuid; v_total integer; v_importees integer;
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if jsonb_typeof(p_lignes) is distinct from 'array' then raise exception 'Le relevé est illisible.' using errcode = 'GF100'; end if;
  v_total := jsonb_array_length(p_lignes);
  if v_total = 0 then raise exception 'Ce relevé ne contient aucune entrée d''argent.' using errcode = 'GF100'; end if;
  if v_total > 5000 then raise exception 'Ce relevé contient plus de 5 000 entrées d''argent : importez une période plus courte.' using errcode = 'GF100'; end if;
  if p_format not in ('csv', 'ofx', 'camt') then raise exception 'Format de relevé inconnu.' using errcode = 'GF100'; end if;

  insert into public.releves_bancaires (organisation_id, nom_fichier, format, nb_importees, nb_doublons)
  values (p_org, left(btrim(coalesce(p_nom, 'relevé')), 200), p_format, 0, 0) returning id into v_releve;

  with brut as (
    select (x ->> 'date')::date as d, left(btrim(coalesce(x ->> 'libelle', '')), 400) as l, (x ->> 'montant_cents')::integer as m, n
      from jsonb_array_elements(p_lignes) with ordinality as e(x, n)
  ), rang as (
    -- Deux entrées identiques le même jour (deux virements de 50 €) restent deux lignes : on les numérote.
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

create function public.rapprocher_ligne(p_ligne uuid, p_bail uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare l public.releves_lignes; b public.baux; v_paiement uuid;
begin
  select * into l from public.releves_lignes where id = p_ligne for update;
  if l.id is null or not private.peut_gerer(l.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if l.statut <> 'a_traiter' then raise exception 'Cette entrée est déjà traitée.' using errcode = 'GF100'; end if;
  select * into b from public.baux where id = p_bail;
  if b.id is null or b.organisation_id <> l.organisation_id then raise exception 'Cette location n''existe pas dans votre compte.' using errcode = 'GF100'; end if;
  v_paiement := public.enregistrer_paiement(p_bail, l.montant_cents, least(l.date_operation, current_date), 'virement', 'locataire',
                                            'Relevé bancaire : ' || left(l.libelle, 120));
  update public.releves_lignes set statut = 'rapproche', bail_id = p_bail, paiement_id = v_paiement, traite_par = (select auth.uid()), traite_le = now() where id = p_ligne;
  return v_paiement;
end $$;

create function public.ignorer_ligne(p_ligne uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.releves_lignes;
begin
  select * into l from public.releves_lignes where id = p_ligne for update;
  if l.id is null or not private.peut_gerer(l.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if l.statut <> 'a_traiter' then raise exception 'Cette entrée est déjà traitée.' using errcode = 'GF100'; end if;
  update public.releves_lignes set statut = 'ignore', traite_par = (select auth.uid()), traite_le = now() where id = p_ligne;
end $$;

create function public.reprendre_ligne(p_ligne uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare l public.releves_lignes;
begin
  select * into l from public.releves_lignes where id = p_ligne for update;
  if l.id is null or not private.peut_gerer(l.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if l.statut <> 'ignore' then raise exception 'Seule une entrée ignorée peut être reprise.' using errcode = 'GF100'; end if;
  update public.releves_lignes set statut = 'a_traiter', traite_par = null, traite_le = null where id = p_ligne;
end $$;

-- Le paiement rapproché est annulé : l'entrée du relevé redevient à traiter.
create function private.liberer_ligne_releve() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.releves_lignes set statut = 'a_traiter', bail_id = null, paiement_id = null, traite_par = null, traite_le = null where paiement_id = new.id;
  return null;
end $$;
create trigger paiements_liberer_releve after update of annule_le on public.paiements
  for each row when (old.annule_le is null and new.annule_le is not null) execute function private.liberer_ligne_releve();

alter table public.releves_bancaires enable row level security;
alter table public.releves_lignes enable row level security;
revoke all on public.releves_bancaires, public.releves_lignes from anon, authenticated;
grant select on public.releves_bancaires, public.releves_lignes to authenticated;
grant all on public.releves_bancaires, public.releves_lignes to service_role;
create policy releves_bancaires_lecture on public.releves_bancaires for select to authenticated using (private.peut_lire(organisation_id));
create policy releves_lignes_lecture on public.releves_lignes for select to authenticated using (private.peut_lire(organisation_id));
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function public.espace_locataire(text) to anon;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;
revoke execute on function public.relances_auto_a_faire(), public.enregistrer_relance_auto(uuid) from authenticated;
