-- =============================================================================
-- Édition Pro — garantie des loyers impayés (GLI) souscrite pour le compte des propriétaires.
-- -----------------------------------------------------------------------------
-- Un contrat porte un taux de cotisation. Les baux y adhèrent. Chaque mois, la
-- cotisation se calcule sur le loyer charges comprises appelé aux baux adhérents :
--   validation   404 propriétaire (logement sous mandat) ou 616 assurance (logement de l'agence)  →  401 assureur
--   paiement     401 assureur  →  5121 fonds mandants ou 512 compte de l'agence, chacun pour sa part
-- La cotisation d'un logement sous mandat vient en déduction du compte rendu de gestion.
-- Code : GF060.
-- =============================================================================

create table public.contrats_gli (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  assureur        text not null check (length(trim(assureur)) > 0),
  numero          text not null,
  taux            numeric(5, 3) not null check (taux > 0 and taux <= 10),   -- % du loyer charges comprises
  date_debut      date not null,
  created_at      timestamptz not null default now()
);
create table public.adhesions_gli (
  bail_id         uuid primary key references public.baux (id) on delete cascade,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  contrat_id      uuid not null references public.contrats_gli (id) on delete restrict,
  date_adhesion   date not null,
  date_fin        date,
  check (date_fin is null or date_fin >= date_adhesion)
);
create table public.cotisations_gli (
  id                 uuid primary key default gen_random_uuid(),
  organisation_id    uuid not null references public.organisations (id) on delete cascade,
  contrat_id         uuid not null references public.contrats_gli (id) on delete restrict,
  mois               date not null check (extract(day from mois) = 1),
  nb                 integer not null,
  assiette_cents     bigint not null,
  total_cents        integer not null,
  detail             jsonb not null,
  statut             text not null default 'calculee' check (statut in ('calculee', 'payee', 'annulee')),
  payee_le           date,
  ecriture_id        uuid references public.ecritures (id),
  paiement_ecriture  uuid references public.ecritures (id),
  created_by         uuid default auth.uid(),
  created_at         timestamptz not null default now()
);
-- Une cotisation en vigueur par contrat et par mois.
create unique index cotisations_gli_une_par_mois on public.cotisations_gli (contrat_id, mois) where statut <> 'annulee';
create trigger cotisations_gli_journal after insert or update or delete on public.cotisations_gli for each row execute function private.journaliser();
alter table public.crg add column gli_cents integer not null default 0;

create function public.creer_contrat_gli(p_org uuid, p_assureur text, p_numero text, p_taux numeric, p_date_debut date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  perform private.exiger_fonctionnalite(p_org, 'assurances_pour_compte');
  if p_taux is null or p_taux <= 0 or p_taux > 10 then
    raise exception 'Le taux de cotisation se situe entre 0 et 10 %% du loyer charges comprises.' using errcode = 'GF060';
  end if;
  insert into public.contrats_gli (organisation_id, assureur, numero, taux, date_debut)
  values (p_org, trim(p_assureur), trim(p_numero), p_taux, p_date_debut) returning id into v_id;
  return v_id;
end $$;

create function public.adherer_gli(p_bail uuid, p_contrat uuid, p_date date) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.baux where id = p_bail;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if not exists (select 1 from public.contrats_gli where id = p_contrat and organisation_id = v_org) then
    raise exception 'Contrat introuvable.' using errcode = 'GF060';
  end if;
  if exists (select 1 from public.adhesions_gli where bail_id = p_bail and date_fin is null) then
    raise exception 'Ce bail est déjà couvert par un contrat de garantie des loyers impayés.' using errcode = 'GF060';
  end if;
  insert into public.adhesions_gli (bail_id, organisation_id, contrat_id, date_adhesion) values (p_bail, v_org, p_contrat, p_date)
  on conflict (bail_id) do update set contrat_id = excluded.contrat_id, date_adhesion = excluded.date_adhesion, date_fin = null;
end $$;

create function public.resilier_gli(p_bail uuid, p_date date) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.baux where id = p_bail;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  update public.adhesions_gli set date_fin = p_date where bail_id = p_bail and date_fin is null and p_date >= date_adhesion;
  if not found then raise exception 'Aucune adhésion en cours à cette date pour ce bail.' using errcode = 'GF060'; end if;
end $$;

-- Cotisation d'un mois : une ligne par bail adhérent ce mois-là.
create function public.simuler_cotisation_gli(p_contrat uuid, p_mois date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.contrats_gli; v_mois date := date_trunc('month', p_mois)::date; v_lignes jsonb;
begin
  select * into c from public.contrats_gli where id = p_contrat;
  if c.id is null or not private.peut_lire(c.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  perform private.exiger_fonctionnalite(c.organisation_id, 'assurances_pour_compte');
  select coalesce(jsonb_agg(jsonb_build_object('bail_id', b.id, 'lot', l.designation, 'mandat_id', l.mandat_id,
           'locataire', (select string_agg(trim(lo.prenom || ' ' || lo.nom), ' et ') from public.bail_parties bp join public.locataires lo on lo.id = bp.locataire_id where bp.bail_id = b.id),
           'assiette_cents', e.total_cents, 'cotisation_cents', round(e.total_cents * c.taux / 100)::integer) order by l.designation), '[]'::jsonb)
    into v_lignes
    from public.adhesions_gli a
    join public.baux b on b.id = a.bail_id and not b.est_demo
    join public.lots l on l.id = b.lot_id
    join public.echeances e on e.bail_id = b.id and e.nature = 'loyer' and date_trunc('month', e.periode_debut) = v_mois and e.total_cents > 0
   where a.contrat_id = p_contrat and a.date_adhesion <= (v_mois + interval '1 month - 1 day')::date and (a.date_fin is null or a.date_fin >= (v_mois + interval '1 month - 1 day')::date);
  return jsonb_build_object('mois', v_mois, 'taux', c.taux, 'lignes', v_lignes, 'nb', jsonb_array_length(v_lignes),
    'assiette_cents', (select coalesce(sum((x ->> 'assiette_cents')::bigint), 0) from jsonb_array_elements(v_lignes) x),
    'total_cents', (select coalesce(sum((x ->> 'cotisation_cents')::bigint), 0) from jsonb_array_elements(v_lignes) x));
end $$;

create function public.valider_cotisation_gli(p_contrat uuid, p_mois date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c public.contrats_gli; s jsonb; v_id uuid; v_mois date := date_trunc('month', p_mois)::date; v_lignes jsonb; v_agence bigint;
begin
  select * into c from public.contrats_gli where id = p_contrat for update;
  if c.id is null or not private.peut_comptabiliser(c.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if exists (select 1 from public.cotisations_gli where contrat_id = p_contrat and mois = v_mois and statut <> 'annulee') then
    raise exception 'La cotisation de ce mois est déjà établie pour ce contrat.' using errcode = 'GF060';
  end if;
  s := public.simuler_cotisation_gli(p_contrat, v_mois);
  if (s ->> 'nb')::integer = 0 then
    raise exception 'Aucun bail adhérent n''a de loyer appelé ce mois-là : pas de cotisation à établir.' using errcode = 'GF060';
  end if;
  insert into public.cotisations_gli (organisation_id, contrat_id, mois, nb, assiette_cents, total_cents, detail, created_by)
  values (c.organisation_id, c.id, v_mois, (s ->> 'nb')::integer, (s ->> 'assiette_cents')::bigint, (s ->> 'total_cents')::integer,
          jsonb_build_object('lignes', s -> 'lignes', 'taux', c.taux), (select auth.uid())) returning id into v_id;
  -- Une ligne au débit de chaque propriétaire concerné ; le reste est une charge d'assurance de l'agence.
  select coalesce(jsonb_agg(jsonb_build_object('compte', '404', 'debit', somme, 'tiers_type', 'proprietaire', 'tiers_id', mandat)), '[]'::jsonb) into v_lignes
    from (select x ->> 'mandat_id' as mandat, sum((x ->> 'cotisation_cents')::integer) as somme
            from jsonb_array_elements(s -> 'lignes') x where x ->> 'mandat_id' is not null group by 1) m;
  select coalesce(sum((x ->> 'cotisation_cents')::integer), 0) into v_agence from jsonb_array_elements(s -> 'lignes') x where x ->> 'mandat_id' is null;
  update public.cotisations_gli set ecriture_id = private.passer_ecriture(c.organisation_id, 'OD', (v_mois + interval '1 month - 1 day')::date,
      'Cotisation GLI ' || to_char(v_mois, 'MM/YYYY') || ', ' || c.assureur,
      v_lignes || jsonb_build_array(jsonb_build_object('compte', '616', 'debit', v_agence), jsonb_build_object('compte', '401', 'credit', (s ->> 'total_cents')::integer)),
      'cotisation_gli', v_id) where id = v_id;
  return v_id;
end $$;

create function public.payer_cotisation_gli(p_cotisation uuid, p_date date) returns void
language plpgsql security definer set search_path = '' as $$
declare k public.cotisations_gli; v_mandants bigint;
begin
  select * into k from public.cotisations_gli where id = p_cotisation for update;
  if k.id is null or not private.peut_comptabiliser(k.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if k.statut <> 'calculee' then raise exception 'Cette cotisation est déjà payée ou annulée.' using errcode = 'GF060'; end if;
  if p_date is null or p_date > current_date then raise exception 'Le paiement ne peut pas être daté dans le futur.' using errcode = 'GF060'; end if;
  select coalesce(sum((x ->> 'cotisation_cents')::integer), 0) into v_mandants from jsonb_array_elements(k.detail -> 'lignes') x where x ->> 'mandat_id' is not null;
  update public.cotisations_gli set statut = 'payee', payee_le = p_date,
         paiement_ecriture = private.passer_ecriture(k.organisation_id, 'BQ', p_date, 'Paiement de la cotisation GLI ' || to_char(k.mois, 'MM/YYYY'),
           jsonb_build_array(jsonb_build_object('compte', '401', 'debit', k.total_cents),
                             jsonb_build_object('compte', '5121', 'credit', v_mandants),
                             jsonb_build_object('compte', '512', 'credit', k.total_cents - v_mandants)), 'paiement_gli', k.id)
   where id = p_cotisation;
end $$;

create function public.annuler_cotisation_gli(p_cotisation uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare k public.cotisations_gli;
begin
  select * into k from public.cotisations_gli where id = p_cotisation for update;
  if k.id is null or not private.peut_comptabiliser(k.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if k.statut <> 'calculee' then raise exception 'Seule une cotisation non payée s''annule.' using errcode = 'GF060'; end if;
  perform private.contrepasser_systeme(k.ecriture_id, current_date, 'Annulation de la cotisation GLI ' || to_char(k.mois, 'MM/YYYY'));
  update public.cotisations_gli set statut = 'annulee' where id = p_cotisation;
end $$;

-- Le compte rendu de gestion déduit les cotisations GLI du mandat établies sur la période.
create or replace function public.simuler_crg(p_mandat uuid, p_debut date, p_fin date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  m public.mandats; v_enc jsonb; v_dep jsonb; v_encaisse bigint; v_dg bigint; v_depenses bigint; v_gli bigint; v_ht integer; v_tva integer; v_net bigint;
begin
  select * into m from public.mandats where id = p_mandat;
  if m.id is null or not private.peut_lire(m.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  perform private.exiger_fonctionnalite(m.organisation_id, 'crg');
  if p_debut is null or p_fin is null or p_fin < p_debut then
    raise exception 'La période du compte rendu n''est pas valable.' using errcode = 'GF041';
  end if;
  if exists (select 1 from public.crg c where c.mandat_id = p_mandat and c.statut = 'valide'
              and daterange(c.periode_debut, c.periode_fin, '[]') && daterange(p_debut, p_fin, '[]')) then
    raise exception 'Un compte rendu validé couvre déjà tout ou partie de cette période.' using errcode = 'GF041';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('date', p.date_paiement, 'lot', l.designation, 'montant_cents', p.montant_cents,
                 'locataire', (select string_agg(trim(lo.prenom || ' ' || lo.nom), ' et ') from public.bail_parties bp join public.locataires lo on lo.id = bp.locataire_id where bp.bail_id = b.id))
                 order by p.date_paiement, p.created_at), '[]'::jsonb),
         coalesce(sum(p.montant_cents), 0)
    into v_enc, v_encaisse
    from public.paiements p join public.baux b on b.id = p.bail_id join public.lots l on l.id = b.lot_id
   where l.mandat_id = p_mandat and p.annule_le is null and p.objet = 'loyer' and p.origine = 'encaissement'
     and p.date_paiement between p_debut and p_fin;
  select coalesce(sum(p.montant_cents), 0) into v_dg
    from public.paiements p join public.baux b on b.id = p.bail_id join public.lots l on l.id = b.lot_id
   where l.mandat_id = p_mandat and p.annule_le is null and p.objet = 'depot_garantie' and p.date_paiement between p_debut and p_fin;
  select coalesce(jsonb_agg(jsonb_build_object('date', d.date_paiement, 'lot', l.designation, 'libelle', d.libelle, 'montant_cents', d.montant_cents)
                 order by d.date_paiement, d.created_at), '[]'::jsonb), coalesce(sum(d.montant_cents), 0)
    into v_dep, v_depenses
    from public.depenses d join public.lots l on l.id = d.lot_id
   where l.mandat_id = p_mandat and d.annulee_le is null and d.date_paiement between p_debut and p_fin;
  -- Cotisations GLI des mois de la période, pour les baux de ce mandat.
  select coalesce(sum((x ->> 'cotisation_cents')::integer), 0) into v_gli
    from public.cotisations_gli k, jsonb_array_elements(k.detail -> 'lignes') x
   where k.organisation_id = m.organisation_id and k.statut <> 'annulee' and k.mois between date_trunc('month', p_debut)::date and p_fin
     and x ->> 'mandat_id' = p_mandat::text;
  v_ht := round(v_encaisse * m.taux_honoraires / 100);
  v_tva := round(v_ht * m.taux_tva / 100);
  v_net := v_encaisse - v_ht - v_tva - v_depenses - v_gli;
  return jsonb_build_object('encaisse_cents', v_encaisse, 'depots_garantie_cents', v_dg, 'assiette_cents', v_encaisse,
    'honoraires_ht_cents', v_ht, 'tva_cents', v_tva, 'depenses_cents', v_depenses, 'gli_cents', v_gli, 'net_cents', v_net,
    'reversement_cents', greatest(v_net, 0), 'taux_honoraires', m.taux_honoraires, 'taux_tva', m.taux_tva,
    'encaissements', v_enc, 'depenses', v_dep);
end $$;

-- La validation du compte rendu retient la cotisation déduite.
create function private.crg_retenir_gli() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.gli_cents := new.encaisse_cents - new.honoraires_ht_cents - new.tva_cents - new.depenses_cents - new.net_cents;
  return new;
end $$;
create trigger crg_gli before insert on public.crg for each row execute function private.crg_retenir_gli();

alter table public.contrats_gli    enable row level security;
alter table public.adhesions_gli   enable row level security;
alter table public.cotisations_gli enable row level security;
revoke all on public.contrats_gli, public.adhesions_gli, public.cotisations_gli from anon, authenticated;
grant select on public.contrats_gli, public.adhesions_gli, public.cotisations_gli to authenticated;
grant all on public.contrats_gli, public.adhesions_gli, public.cotisations_gli to service_role;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;
create policy contrats_gli_lecture on public.contrats_gli for select to authenticated using (private.peut_lire(organisation_id));
create policy adhesions_gli_lecture on public.adhesions_gli for select to authenticated using (private.peut_lire(organisation_id));
create policy cotisations_gli_lecture on public.cotisations_gli for select to authenticated using (private.peut_lire(organisation_id));
