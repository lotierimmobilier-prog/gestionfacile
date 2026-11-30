-- =============================================================================
-- Compte agence : une dépense n'est jamais répartie entre des propriétaires différents. Codes : GF350 à GF355.
-- -----------------------------------------------------------------------------
-- Gestion pour compte de tiers : l'argent d'un propriétaire n'est pas celui d'un autre. La migration 64 répartissait une dépense saisie pour
-- « Tous » sur tous les logements du compte ; en compte agence, cela mélangeait les propriétaires. Désormais, en compte agence (organisations.type = 'agence') :
--   - « Tous » est refusé par la base (GF350), pas seulement par le formulaire ;
--   - une dépense se rattache à UN logement, UN immeuble, UN mandat (propriétaire) ou aux FRAIS PROPRES DE L'AGENCE (jamais imputés à un propriétaire) ;
--   - la dépense d'un mandat est répartie entre les seuls logements de CE mandat ; celle d'un immeuble n'est admise que si ses logements en gestion
--     relèvent d'un seul mandat (GF351) ;
--   - les dépenses « Tous » déjà saisies ne sont PAS réécrites : elles sont signalées « à réaffecter », exclues des rapports par mandant, et se
--     rattachent une à une par `reaffecter_depense`, action tracée (table depenses_reaffectations) et réversible (`annuler_reaffectation_depense`).
-- Les comptes particulier, Plus et Pro (hors agence) ne changent pas : « Tous » reste réparti comme avant.
--
-- Colonnes nouvelles de `depenses` (toutes avec défaut : les lignes existantes ne bougent pas) : mandat_id, immeuble_id, frais_agence.
-- Fonctions : enregistrer_depense_rattachee (nouvelle saisie), enregistrer_depense (ancienne signature, conservée, mêmes effets hors agence),
--   reaffecter_depense, annuler_reaffectation_depense, depenses_a_reaffecter, bilan_annuel_agence (bilan par mandant), rapport_agence (vue globale),
--   simuler_crg (reprise de la version de la migration 43 : seule la lecture des dépenses change, elle passe par private.depenses_du_mandat).
-- Retour arrière : supabase/retour/20261127000072_depenses_agence_cloisonnees.sql.
-- Codes : GF350 « Tous » refusé en agence ; GF351 rattachement impossible ; GF352 frais d'agence hors compte agence ;
--         GF353 réaffectation impossible ; GF354 annulation de réaffectation impossible ; GF355 mandat inconnu pour le rapport.
-- =============================================================================

alter table public.depenses
  add column mandat_id    uuid references public.mandats (id) on delete restrict,
  add column immeuble_id  uuid references public.immeubles (id) on delete restrict,
  add column frais_agence boolean not null default false;
-- Une seule cible à la fois ; des frais d'agence n'ont ni logement, ni immeuble, ni mandat.
alter table public.depenses add constraint depenses_une_seule_cible
  check (num_nonnulls(lot_id, mandat_id, immeuble_id) <= 1 and not (frais_agence and num_nonnulls(lot_id, mandat_id, immeuble_id) > 0));
create index depenses_mandat_idx on public.depenses (mandat_id) where mandat_id is not null;
create index depenses_immeuble_idx on public.depenses (immeuble_id) where immeuble_id is not null;

-- Trace des réaffectations : qui, quand, avant / après. Aucune écriture directe : seules les fonctions ci-dessous y touchent.
create table public.depenses_reaffectations (
  id                  uuid primary key default gen_random_uuid(),
  organisation_id     uuid not null references public.organisations (id) on delete cascade,
  depense_id          uuid not null references public.depenses (id) on delete cascade,
  avant               jsonb not null,
  apres               jsonb not null,
  ecriture_contrepasse uuid references public.ecritures (id),
  ecriture_nouvelle   uuid references public.ecritures (id),
  annule_le           timestamptz,
  annule_par          uuid,
  created_by          uuid default auth.uid(),
  created_at          timestamptz not null default now()
);
create index depenses_reaffectations_depense_idx on public.depenses_reaffectations (depense_id, created_at);
create trigger depenses_reaffectations_journal after insert or update or delete on public.depenses_reaffectations for each row execute function private.journaliser();
alter table public.depenses_reaffectations enable row level security;
revoke all on public.depenses_reaffectations from anon, authenticated;
grant select on public.depenses_reaffectations to authenticated;
grant all on public.depenses_reaffectations to service_role;
create policy depenses_reaffectations_lecture on public.depenses_reaffectations for select to authenticated using (private.peut_lire(organisation_id));

-- Aides -----------------------------------------------------------------------------------------------------------------------------------------
create function private.est_agence(p_org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organisations o where o.id = p_org and o.type = 'agence')
$$;

-- Le ou les mandats dont relèvent les logements en gestion d'un immeuble (vacants ou loués, hors exemples).
create function private.mandats_de_l_immeuble(p_immeuble uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct coalesce(l.mandat_id, '00000000-0000-0000-0000-000000000000'::uuid)), '{}')
    from public.lots l where l.immeuble_id = p_immeuble and not l.est_demo and l.statut in ('vacant', 'loue')
$$;
-- Vrai si l'immeuble réunit des logements de plusieurs propriétaires (ou sous mandat et hors mandat) : sa dépense ne peut pas être imputée.
create function private.immeuble_mixte(p_immeuble uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(array_length(private.mandats_de_l_immeuble(p_immeuble), 1), 0) > 1
$$;
-- Le mandat unique d'un immeuble ; nul s'il n'a aucun logement en gestion, des logements hors mandat, ou plusieurs mandats.
create function private.mandat_de_l_immeuble(p_immeuble uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select case when array_length(m, 1) = 1 and m[1] <> '00000000-0000-0000-0000-000000000000'::uuid then m[1] end
    from (select private.mandats_de_l_immeuble(p_immeuble) as m) x
$$;
-- Le mandat sur les fonds duquel une dépense est payée (compte 404 du propriétaire) ; nul pour une dépense propre à l'agence ou sans mandat.
create function private.mandat_de_la_depense(d public.depenses) returns uuid
language sql stable security definer set search_path = '' as $$
  select case when d.lot_id is not null then (select l.mandat_id from public.lots l where l.id = d.lot_id)
              when d.mandat_id is not null then d.mandat_id
              when d.immeuble_id is not null then private.mandat_de_l_immeuble(d.immeuble_id) end
$$;

-- Vérifie une cible de dépense et rend les colonnes à écrire. portee : 'logement', 'immeuble', 'mandat', 'agence' ou 'tous'.
create function private.cible_depense(p_org uuid, p_portee text, p_cible uuid,
  out o_lot uuid, out o_mandat uuid, out o_immeuble uuid, out o_frais boolean) returns record
language plpgsql stable security definer set search_path = '' as $$
declare v_agence boolean := private.est_agence(p_org);
begin
  o_frais := false;
  case p_portee
    when 'logement' then
      if p_cible is null or not exists (select 1 from public.lots where id = p_cible and organisation_id = p_org) then
        raise exception 'Ce logement n''appartient pas à ce compte.' using errcode = 'GF031';
      end if;
      o_lot := p_cible;
    when 'tous' then
      if v_agence then
        raise exception 'En compte agence, une dépense ne peut pas être répartie entre tous les logements : ils appartiennent à des propriétaires différents. Rattachez-la à un logement, à un immeuble, à un propriétaire (mandat) ou aux frais de l''agence.' using errcode = 'GF350';
      end if;
    when 'mandat' then
      if not v_agence then raise exception 'Le rattachement à un propriétaire n''existe qu''en compte agence.' using errcode = 'GF351'; end if;
      if p_cible is null or not exists (select 1 from public.mandats where id = p_cible and organisation_id = p_org) then
        raise exception 'Ce mandat n''appartient pas à ce compte.' using errcode = 'GF351';
      end if;
      o_mandat := p_cible;
    when 'immeuble' then
      if not v_agence then raise exception 'Le rattachement à un immeuble n''existe qu''en compte agence.' using errcode = 'GF351'; end if;
      if p_cible is null or not exists (select 1 from public.immeubles where id = p_cible and organisation_id = p_org) then
        raise exception 'Cet immeuble n''appartient pas à ce compte.' using errcode = 'GF351';
      end if;
      if coalesce(array_length(private.mandats_de_l_immeuble(p_cible), 1), 0) = 0 then
        raise exception 'Cet immeuble n''a aucun logement en gestion : rattachez la dépense à un logement ou à un propriétaire.' using errcode = 'GF351';
      end if;
      if private.immeuble_mixte(p_cible) then
        raise exception 'Cet immeuble réunit des logements de propriétaires différents : une dépense ne peut pas leur être partagée. Rattachez-la à chaque logement, ou à un propriétaire.' using errcode = 'GF351';
      end if;
      o_immeuble := p_cible;
    when 'agence' then
      if not v_agence then raise exception 'Les frais propres à l''agence n''existent qu''en compte agence.' using errcode = 'GF352'; end if;
      o_frais := true;
    else
      raise exception 'Rattachement de la dépense inconnu.' using errcode = 'GF351';
  end case;
end $$;

-- Écriture comptable d'une dépense : sur les fonds du propriétaire (404 / 5121) quand elle relève d'un mandat, sinon charge / banque de l'agence.
create function private.ecrire_depense(p_org uuid, p_depense uuid, p_mandat uuid, p_categorie public.depense_categorie, p_montant integer,
                                       p_date date, p_libelle text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_compte text;
begin
  v_compte := case p_categorie
    when 'gestion' then '622' when 'autre_deductible' then '622' when 'assurance' then '616' when 'travaux' then '615'
    when 'taxe_fonciere' then '635' when 'interets_emprunt' then '661' when 'non_deductible' then '671' else '614' end;
  insert into public.comptes (organisation_id, numero, libelle, nature, est_systeme)
  values (p_org, '671', 'Charges non déductibles', 'charge', true) on conflict (organisation_id, numero) do nothing;
  return private.passer_ecriture(p_org, 'AC', p_date, p_libelle,
    case when p_mandat is not null then jsonb_build_array(
           jsonb_build_object('compte', '404', 'debit', p_montant, 'tiers_type', 'proprietaire', 'tiers_id', p_mandat),
           jsonb_build_object('compte', '5121', 'credit', p_montant))
         else jsonb_build_array(jsonb_build_object('compte', v_compte, 'debit', p_montant),
                                jsonb_build_object('compte', '512', 'credit', p_montant)) end,
    'depense', p_depense);
end $$;

-- Saisie d'une dépense ----------------------------------------------------------------------------------------------------------------------------
create function public.enregistrer_depense_rattachee(p_org uuid, p_portee text, p_cible uuid, p_date date, p_libelle text, p_fournisseur text,
                                                     p_montant_cents integer, p_categorie public.depense_categorie) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid; c record; d public.depenses;
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if coalesce(p_montant_cents, 0) <= 0 then raise exception 'Le montant de la dépense doit être supérieur à zéro.' using errcode = 'GF031'; end if;
  select * into c from private.cible_depense(p_org, p_portee, p_cible);
  if p_date > current_date then raise exception 'Une dépense ne peut pas être datée dans le futur.' using errcode = 'GF031'; end if;
  insert into public.depenses (organisation_id, lot_id, mandat_id, immeuble_id, frais_agence, date_paiement, libelle, fournisseur, montant_cents, categorie, created_by)
  values (p_org, c.o_lot, c.o_mandat, c.o_immeuble, c.o_frais, p_date, trim(p_libelle), nullif(trim(p_fournisseur), ''), p_montant_cents, p_categorie, (select auth.uid()))
  returning * into d;
  v_id := d.id;
  update public.depenses set ecriture_id = private.ecrire_depense(p_org, v_id, private.mandat_de_la_depense(d), p_categorie, p_montant_cents, p_date, trim(p_libelle))
   where id = v_id;
  return v_id;
end $$;

-- Ancienne signature, conservée : « sans logement » veut dire « Tous » (refusé en compte agence), sinon le logement.
create or replace function public.enregistrer_depense(p_org uuid, p_lot uuid, p_date date, p_libelle text, p_fournisseur text,
                                                      p_montant_cents integer, p_categorie public.depense_categorie) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  return public.enregistrer_depense_rattachee(p_org, case when p_lot is null then 'tous' else 'logement' end, p_lot, p_date, p_libelle, p_fournisseur,
                                              p_montant_cents, p_categorie);
end $$;

-- Dépenses à réaffecter -----------------------------------------------------------------------------------------------------------------------------
-- Compte agence : une dépense sans logement, sans immeuble, sans mandat et qui n'est pas un frais d'agence (l'ancien « Tous »), ou rattachée à un
-- immeuble devenu mixte. Elle n'est imputée à aucun propriétaire tant qu'on ne l'a pas réaffectée.
create function private.depenses_a_reaffecter(p_org uuid, p_debut date, p_fin date)
returns table (id uuid, date_paiement date, libelle text, fournisseur text, montant_cents integer, categorie text, motif text)
language sql stable security definer set search_path = '' as $$
  select d.id, d.date_paiement, d.libelle, d.fournisseur, d.montant_cents, d.categorie::text,
         case when d.immeuble_id is null then 'tous' else 'immeuble_mixte' end
    from public.depenses d
   where d.organisation_id = p_org and private.est_agence(p_org) and d.annulee_le is null and not d.frais_agence and d.lot_id is null
     and d.date_paiement between p_debut and p_fin
     and ((d.mandat_id is null and d.immeuble_id is null) or (d.immeuble_id is not null and private.immeuble_mixte(d.immeuble_id)))
   order by d.date_paiement desc, d.created_at desc
$$;

create function public.depenses_a_reaffecter(p_org uuid)
returns table (id uuid, date_paiement date, libelle text, fournisseur text, montant_cents integer, categorie text, motif text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.peut_lire(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  return query select * from private.depenses_a_reaffecter(p_org, date '0001-01-01', date '9999-12-31');
end $$;

create function public.reaffecter_depense(p_depense uuid, p_portee text, p_cible uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  d public.depenses; c record; v_id uuid; v_avant jsonb; v_apres jsonb; v_mandat_avant uuid; v_mandat_apres uuid; v_contre uuid; v_nouvelle uuid;
begin
  select * into d from public.depenses where id = p_depense for update;
  if d.id is null or not private.peut_gerer(d.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if p_portee = 'tous' then raise exception 'Choisissez un logement, un immeuble, un propriétaire ou les frais de l''agence.' using errcode = 'GF350'; end if;
  if d.annulee_le is not null or not exists (select 1 from private.depenses_a_reaffecter(d.organisation_id, date '0001-01-01', date '9999-12-31') r where r.id = d.id) then
    raise exception 'Cette dépense n''est pas à réaffecter.' using errcode = 'GF353';
  end if;
  select * into c from private.cible_depense(d.organisation_id, p_portee, p_cible);
  v_mandat_avant := private.mandat_de_la_depense(d);
  v_avant := jsonb_build_object('lot_id', d.lot_id, 'mandat_id', d.mandat_id, 'immeuble_id', d.immeuble_id, 'frais_agence', d.frais_agence);
  v_apres := jsonb_build_object('lot_id', c.o_lot, 'mandat_id', c.o_mandat, 'immeuble_id', c.o_immeuble, 'frais_agence', c.o_frais);
  update public.depenses set lot_id = c.o_lot, mandat_id = c.o_mandat, immeuble_id = c.o_immeuble, frais_agence = c.o_frais where id = d.id returning * into d;
  v_mandat_apres := private.mandat_de_la_depense(d);
  -- L'écriture ne change que si l'argent ne vient plus des mêmes fonds : on contrepasse l'ancienne et on repasse la nouvelle (jamais de modification).
  if v_mandat_apres is distinct from v_mandat_avant then
    if d.ecriture_id is not null then v_contre := private.contrepasser_systeme(d.ecriture_id, current_date, 'Réaffectation : ' || d.libelle); end if;
    v_nouvelle := private.ecrire_depense(d.organisation_id, d.id, v_mandat_apres, d.categorie, d.montant_cents, current_date, 'Réaffectation : ' || d.libelle);
    update public.depenses set ecriture_id = v_nouvelle where id = d.id;
  end if;
  insert into public.depenses_reaffectations (organisation_id, depense_id, avant, apres, ecriture_contrepasse, ecriture_nouvelle)
  values (d.organisation_id, d.id, v_avant, v_apres, v_contre, v_nouvelle) returning id into v_id;
  return v_id;
end $$;

-- Annule la dernière réaffectation : la dépense redevient « à réaffecter » (rien n'est effacé : contrepassation, trace conservée).
create function public.annuler_reaffectation_depense(p_depense uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.depenses; r public.depenses_reaffectations; v_mandat_avant uuid; v_mandat_apres uuid; v_nouvelle uuid;
begin
  select * into d from public.depenses where id = p_depense for update;
  if d.id is null or not private.peut_gerer(d.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  select * into r from public.depenses_reaffectations where depense_id = p_depense and annule_le is null order by created_at desc, id desc limit 1 for update;
  if r.id is null then raise exception 'Cette dépense n''a pas été réaffectée.' using errcode = 'GF354'; end if;
  if d.annulee_le is not null then raise exception 'Cette dépense est annulée.' using errcode = 'GF354'; end if;
  v_mandat_avant := private.mandat_de_la_depense(d);
  update public.depenses set lot_id = (r.avant ->> 'lot_id')::uuid, mandat_id = (r.avant ->> 'mandat_id')::uuid,
         immeuble_id = (r.avant ->> 'immeuble_id')::uuid, frais_agence = (r.avant ->> 'frais_agence')::boolean where id = d.id returning * into d;
  v_mandat_apres := private.mandat_de_la_depense(d);
  if v_mandat_apres is distinct from v_mandat_avant then
    if d.ecriture_id is not null then perform private.contrepasser_systeme(d.ecriture_id, current_date, 'Annulation de la réaffectation : ' || d.libelle); end if;
    v_nouvelle := private.ecrire_depense(d.organisation_id, d.id, v_mandat_apres, d.categorie, d.montant_cents, current_date, 'Annulation de la réaffectation : ' || d.libelle);
    update public.depenses set ecriture_id = v_nouvelle where id = d.id;
  end if;
  update public.depenses_reaffectations set annule_le = now(), annule_par = (select auth.uid()) where id = r.id;
end $$;

-- Répartition à la lecture ---------------------------------------------------------------------------------------------------------------------------
-- Reprend private.depenses_tous_reparties (migration 64), même clé de répartition et mêmes arrondis, avec en plus la cible de la dépense :
--   « Tous » (comptes hors agence seulement) : tous les logements en gestion ;
--   un mandat : les logements de CE mandat seulement ; un immeuble : les logements de CET immeuble (refusé s'il est mixte).
-- Une dépense « Tous » d'un compte agence n'est pas répartie : elle est « à réaffecter ». Les frais propres de l'agence ne sont jamais répartis.
drop function private.depenses_tous_reparties(uuid, date, date);
create function private.depenses_tous_reparties(p_org uuid, p_debut date, p_fin date)
returns table (depense_id uuid, lot_id uuid, mandat_id uuid, date_paiement date, categorie text, montant_cents bigint)
language sql stable security definer set search_path = '' as $$
  with d as (
    select x.id, x.date_paiement, x.categorie::text as categorie, x.montant_cents, x.mandat_id, x.immeuble_id
      from public.depenses x
     where x.organisation_id = p_org and x.lot_id is null and x.annulee_le is null and not x.frais_agence and x.date_paiement between p_debut and p_fin
       and (x.mandat_id is not null or x.immeuble_id is not null or not private.est_agence(p_org))
       and (x.immeuble_id is null or not private.immeuble_mixte(x.immeuble_id))
  ), cand as (
    select d.id as dep, l.id as lot, l.mandat_id as mandat, l.designation, l.prix_achat_cents, l.surface_m2
      from d join public.lots l
        on l.organisation_id = p_org and not l.est_demo and l.statut in ('vacant', 'loue')
       and (l.date_achat is null or l.date_achat <= d.date_paiement)
       and ((d.mandat_id is null and d.immeuble_id is null) or l.mandat_id = d.mandat_id or l.immeuble_id = d.immeuble_id)
  ), cles as (
    select dep, case when bool_and(prix_achat_cents is not null) then 'prix' when bool_and(surface_m2 is not null) then 'surface' else 'egal' end as cle
      from cand group by dep
  ), poids as (
    select c.dep, c.lot, c.mandat,
           case m.cle when 'prix' then c.prix_achat_cents::numeric when 'surface' then c.surface_m2 * 100 else 1::numeric end as w,
           row_number() over (partition by c.dep order by c.designation, c.lot) as rang
      from cand c join cles m on m.dep = c.dep
  ), part as (
    select p.dep, p.lot, p.mandat, p.rang,
           floor(d.montant_cents * p.w / sum(p.w) over (partition by p.dep))::bigint as m
      from poids p join d on d.id = p.dep
  )
  select d.id, p.lot, p.mandat, d.date_paiement, d.categorie,
         p.m + case when p.rang = 1 then d.montant_cents - sum(p.m) over (partition by p.dep) else 0 end
    from part p join d on d.id = p.dep
   order by d.date_paiement, d.id, p.rang
$$;

create or replace function public.depenses_reparties(p_org uuid, p_debut date, p_fin date)
returns table (lot_id uuid, date_paiement date, categorie text, montant_cents bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.peut_lire(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  return query
    select x.lot_id, x.date_paiement, x.categorie::text, x.montant_cents::bigint
      from public.depenses x
     where x.organisation_id = p_org and x.annulee_le is null and x.date_paiement between p_debut and p_fin and not x.frais_agence
       and (x.lot_id is not null
            or (not exists (select 1 from private.depenses_tous_reparties(p_org, p_debut, p_fin) r where r.depense_id = x.id)
                -- ni « Tous » d'un compte agence ni immeuble mixte : à réaffecter, hors de tous les calculs par logement
                and (x.mandat_id is not null or x.immeuble_id is not null or not private.est_agence(p_org))
                and (x.immeuble_id is null or not private.immeuble_mixte(x.immeuble_id))))
    union all
    select r.lot_id, r.date_paiement, r.categorie, r.montant_cents from private.depenses_tous_reparties(p_org, p_debut, p_fin) r;
end $$;

-- Compte rendu de gestion ----------------------------------------------------------------------------------------------------------------------------
-- Les dépenses du propriétaire pour une période : celles de ses logements, celles de son mandat et celles d'un immeuble qui ne relève que de lui.
-- Les frais propres de l'agence et les dépenses à réaffecter n'y sont jamais.
create function private.depenses_du_mandat(p_mandat uuid, p_debut date, p_fin date)
returns table (date_paiement date, lot text, libelle text, montant_cents integer, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select d.date_paiement, l.designation, d.libelle, d.montant_cents, d.created_at
    from public.depenses d join public.lots l on l.id = d.lot_id
   where l.mandat_id = p_mandat and d.annulee_le is null and d.date_paiement between p_debut and p_fin
  union all
  select d.date_paiement, 'Ensemble du mandat', d.libelle, d.montant_cents, d.created_at
    from public.depenses d
   where d.mandat_id = p_mandat and d.lot_id is null and d.annulee_le is null and d.date_paiement between p_debut and p_fin
  union all
  select d.date_paiement, i.nom, d.libelle, d.montant_cents, d.created_at
    from public.depenses d join public.immeubles i on i.id = d.immeuble_id
   where d.immeuble_id is not null and d.lot_id is null and d.annulee_le is null and d.date_paiement between p_debut and p_fin
     and private.mandat_de_l_immeuble(d.immeuble_id) = p_mandat
$$;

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
  select coalesce(jsonb_agg(jsonb_build_object('date', x.date_paiement, 'lot', x.lot, 'libelle', x.libelle, 'montant_cents', x.montant_cents)
                 order by x.date_paiement, x.created_at), '[]'::jsonb), coalesce(sum(x.montant_cents), 0)
    into v_dep, v_depenses
    from private.depenses_du_mandat(p_mandat, p_debut, p_fin) x;
  select coalesce(sum(coalesce((x ->> 'facture_cents')::integer, (x ->> 'cotisation_cents')::integer)), 0) into v_gli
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

-- Rapports : un propriétaire à la fois, et la vue globale de l'agence -----------------------------------------------------------------------------------
-- Même forme que bilan_annuel_complet (la 2044 et le micro-BIC se calculent dessus), restreinte aux logements d'UN mandat quand p_mandat est donné,
-- avec : le mandat (numéro, propriétaire, taux), les honoraires et la TVA des CRG validés de l'année, les dépenses du mandat sans logement
-- (`depenses_sans_logement`), les frais propres de l'agence (vue globale seulement) et le décompte des dépenses à réaffecter.
-- Hors compte agence : le bilan complet, sans rien d'autre.
create function public.bilan_annuel_agence(p_org uuid, p_annee integer, p_mandat uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_debut date := make_date(p_annee, 1, 1); v_fin date := make_date(p_annee, 12, 31); v jsonb; v_lots jsonb; v_sans jsonb; v_frais jsonb; v_info jsonb := 'null'::jsonb;
  v_nb integer; v_somme bigint; v_hon jsonb;
begin
  if not private.peut_lire(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  v := public.bilan_annuel_complet(p_org, p_annee);
  if not private.est_agence(p_org) then return v; end if;
  if p_mandat is not null then
    select jsonb_build_object('mandat_id', m.id, 'numero', m.numero, 'proprietaire', trim(coalesce(p.prenom, '') || ' ' || p.nom),
             'taux_honoraires', m.taux_honoraires, 'taux_tva', m.taux_tva) into v_info
      from public.mandats m join public.proprietaires p on p.id = m.proprietaire_id where m.id = p_mandat and m.organisation_id = p_org;
    if v_info is null then raise exception 'Ce mandat n''appartient pas à ce compte.' using errcode = 'GF355'; end if;
  end if;
  select coalesce(jsonb_agg(e.lot || jsonb_build_object('mandat_id', l.mandat_id) order by e.ord), '[]'::jsonb) into v_lots
    from jsonb_array_elements(coalesce(v -> 'lots', '[]'::jsonb)) with ordinality e(lot, ord)
    join public.lots l on l.id = (e.lot ->> 'lot_id')::uuid
   where p_mandat is null or l.mandat_id = p_mandat;
  -- Dépenses imputées à un propriétaire mais qu'aucun logement ne peut recevoir (mandat sans logement en gestion, immeuble vide).
  with rep as (select r.depense_id from private.depenses_tous_reparties(p_org, v_debut, v_fin) r)
  select coalesce(jsonb_object_agg(categorie, total), '{}'::jsonb) into v_sans
    from (select d.categorie::text as categorie, sum(d.montant_cents)::bigint as total from public.depenses d
           where d.organisation_id = p_org and d.lot_id is null and d.annulee_le is null and not d.frais_agence
             and d.date_paiement between v_debut and v_fin and (d.mandat_id is not null or d.immeuble_id is not null)
             and (d.immeuble_id is null or not private.immeuble_mixte(d.immeuble_id))
             and not exists (select 1 from rep where rep.depense_id = d.id)
             and (p_mandat is null or d.mandat_id = p_mandat)
           group by d.categorie) x;
  select coalesce(jsonb_object_agg(categorie, total), '{}'::jsonb) into v_frais
    from (select d.categorie::text as categorie, sum(d.montant_cents)::bigint as total from public.depenses d
           where d.organisation_id = p_org and d.annulee_le is null and d.frais_agence and d.date_paiement between v_debut and v_fin
             and p_mandat is null group by d.categorie) x;
  select count(*), coalesce(sum(r.montant_cents), 0) into v_nb, v_somme from private.depenses_a_reaffecter(p_org, v_debut, v_fin) r;
  select jsonb_build_object('nb_crg', count(*), 'ht_cents', coalesce(sum(c.honoraires_ht_cents), 0), 'tva_cents', coalesce(sum(c.tva_cents), 0)) into v_hon
    from public.crg c where c.organisation_id = p_org and c.statut = 'valide' and c.periode_fin between v_debut and v_fin and (p_mandat is null or c.mandat_id = p_mandat);
  return jsonb_build_object('annee', p_annee, 'lots', v_lots, 'depenses_sans_logement', v_sans, 'frais_agence', v_frais,
    'a_reaffecter', jsonb_build_object('nombre', v_nb, 'montant_cents', v_somme), 'mandat', v_info, 'honoraires', v_hon);
end $$;

-- Vue globale de l'agence : par mandat, les loyers encaissés pour le compte de tiers, les dépenses imputées au propriétaire, les honoraires HT et la TVA
-- des CRG validés (par date de fin de période). La TVA déductible de l'agence n'est pas suivie : aucune valeur n'est donnée.
create function public.rapport_agence(p_org uuid, p_annee integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_debut date := make_date(p_annee, 1, 1); v_fin date := make_date(p_annee, 12, 31); v jsonb; v_lignes jsonb; v_frais jsonb; v_nb integer; v_somme bigint; v_sans jsonb;
begin
  if not private.peut_lire(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if not private.est_agence(p_org) then raise exception 'Cette vue est réservée aux comptes agence.' using errcode = 'GF355'; end if;
  v := public.bilan_annuel_complet(p_org, p_annee);
  with par_lot as (
    select l.mandat_id, (e ->> 'loyers_cents')::bigint as loyers, (e ->> 'charges_cents')::bigint as charges,
           coalesce((select sum(x.value::bigint) from jsonb_each_text(e -> 'depenses') x), 0) as dep,
           coalesce((select sum(x.value::bigint) from jsonb_each_text(e -> 'depenses') x
                      where x.key in ('entretien_recuperable', 'consommations_communes', 'teom', 'autre_recuperable')), 0) as recup
      from jsonb_array_elements(coalesce(v -> 'lots', '[]'::jsonb)) e join public.lots l on l.id = (e ->> 'lot_id')::uuid
  ), agr as (
    select mandat_id, sum(loyers)::bigint as loyers, sum(charges)::bigint as charges, sum(dep - recup)::bigint as dep_proprietaire, sum(dep)::bigint as dep_total
      from par_lot group by mandat_id
  ), rep as (
    select r.depense_id from private.depenses_tous_reparties(p_org, v_debut, v_fin) r
  ), sans as (
    select d.mandat_id, sum(d.montant_cents)::bigint as total from public.depenses d
     where d.organisation_id = p_org and d.lot_id is null and d.mandat_id is not null and d.annulee_le is null and d.date_paiement between v_debut and v_fin
       and not exists (select 1 from rep where rep.depense_id = d.id)
     group by d.mandat_id
  ), crg_an as (
    select c.mandat_id, count(*)::integer as nb, sum(c.honoraires_ht_cents)::bigint as ht, sum(c.tva_cents)::bigint as tva from public.crg c
     where c.organisation_id = p_org and c.statut = 'valide' and c.periode_fin between v_debut and v_fin group by c.mandat_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'mandat_id', m.id, 'numero', m.numero, 'proprietaire', trim(coalesce(p.prenom, '') || ' ' || p.nom),
           'taux_honoraires', m.taux_honoraires, 'taux_tva', m.taux_tva,
           'nb_logements', (select count(*) from public.lots l where l.mandat_id = m.id and not l.est_demo),
           'loyers_cents', coalesce(a.loyers, 0), 'charges_cents', coalesce(a.charges, 0),
           'depenses_proprietaire_cents', coalesce(a.dep_proprietaire, 0) + coalesce(s.total, 0),
           'honoraires_ht_cents', coalesce(c.ht, 0), 'tva_cents', coalesce(c.tva, 0), 'nb_crg', coalesce(c.nb, 0)) order by m.numero), '[]'::jsonb)
    into v_lignes
    from public.mandats m join public.proprietaires p on p.id = m.proprietaire_id
    left join agr a on a.mandat_id = m.id left join sans s on s.mandat_id = m.id left join crg_an c on c.mandat_id = m.id
   where m.organisation_id = p_org and m.date_debut <= v_fin and (m.date_fin is null or m.date_fin >= v_debut);
  -- Logements du compte qui ne sont sous aucun mandat : ce ne sont pas des fonds de tiers, ils sont comptés à part.
  select jsonb_build_object('nb_logements', count(*), 'loyers_cents', coalesce(sum((e ->> 'loyers_cents')::bigint), 0), 'charges_cents', coalesce(sum((e ->> 'charges_cents')::bigint), 0))
    into v_sans from jsonb_array_elements(coalesce(v -> 'lots', '[]'::jsonb)) e join public.lots l on l.id = (e ->> 'lot_id')::uuid where l.mandat_id is null;
  select coalesce(jsonb_object_agg(categorie, total), '{}'::jsonb) into v_frais
    from (select d.categorie::text as categorie, sum(d.montant_cents)::bigint as total from public.depenses d
           where d.organisation_id = p_org and d.annulee_le is null and d.frais_agence and d.date_paiement between v_debut and v_fin group by d.categorie) x;
  select count(*), coalesce(sum(r.montant_cents), 0) into v_nb, v_somme from private.depenses_a_reaffecter(p_org, v_debut, v_fin) r;
  return jsonb_build_object('annee', p_annee, 'mandats', v_lignes, 'frais_agence', v_frais, 'hors_mandat', v_sans,
    'a_reaffecter', jsonb_build_object('nombre', v_nb, 'montant_cents', v_somme));
end $$;

-- Droits ---------------------------------------------------------------------------------------------------------------------------------------------
-- Seulement les fonctions créées ici : un « revoke / grant sur toutes les fonctions » rouvrirait celles que des migrations plus récentes ont fermées.
revoke execute on function public.enregistrer_depense_rattachee(uuid, text, uuid, date, text, text, integer, public.depense_categorie),
  public.depenses_a_reaffecter(uuid), public.reaffecter_depense(uuid, text, uuid), public.annuler_reaffectation_depense(uuid),
  public.bilan_annuel_agence(uuid, integer, uuid), public.rapport_agence(uuid, integer) from public, anon;
grant execute on function public.enregistrer_depense_rattachee(uuid, text, uuid, date, text, text, integer, public.depense_categorie),
  public.depenses_a_reaffecter(uuid), public.reaffecter_depense(uuid, text, uuid), public.annuler_reaffectation_depense(uuid),
  public.bilan_annuel_agence(uuid, integer, uuid), public.rapport_agence(uuid, integer) to authenticated, service_role;
revoke execute on function private.est_agence(uuid), private.mandats_de_l_immeuble(uuid), private.immeuble_mixte(uuid), private.mandat_de_l_immeuble(uuid),
  private.mandat_de_la_depense(public.depenses), private.cible_depense(uuid, text, uuid), private.ecrire_depense(uuid, uuid, uuid, public.depense_categorie, integer, date, text),
  private.depenses_a_reaffecter(uuid, date, date), private.depenses_tous_reparties(uuid, date, date), private.depenses_du_mandat(uuid, date, date)
  from public, anon, authenticated;
