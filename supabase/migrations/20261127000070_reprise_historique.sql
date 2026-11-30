-- =============================================================================
-- Reprise de l'historique d'un bail en cours.
-- -----------------------------------------------------------------------------
-- Un bail saisi avec une date d'entrée ancienne générait tous les loyers depuis cette date, « en retard ». Cette migration permet
-- de dire : « le locataire est à jour jusqu'au mois M, il doit (ou a d'avance) X € à cette date ». Les loyers antérieurs ne sont
-- alors ni appelés, ni en retard, ni relancés, ni encaissés, ni honorés, ni portés aux comptes rendus de gestion ou aux bilans
-- fiscaux : ils n'existent pas dans les échéances du bail.
--   * À la création du bail : les loyers antérieurs ne sont pas générés (baux.reprise_avant borne la génération).
--   * Sur un bail déjà saisi : les loyers antérieurs sont ARCHIVÉS (echeances_reprises) puis retirés des échéances ; leur écriture
--     est contrepassée (une écriture validée ne se modifie ni ne se supprime). L'annulation est possible : les échéances
--     reviennent, avec une nouvelle écriture, tant qu'aucune période comptable clôturée ne s'y oppose.
--   * Le solde de reprise devient UNE ligne « Solde de reprise au [date] » : une échéance (nature « reprise ») s'il est dû, un
--     crédit imputé sur les loyers suivants (comme un trop-perçu) s'il s'agit d'une avance. Écriture à-nouveau (journal AN,
--     compte d'attente 467), jamais un produit : l'agence n'a pas encaissé ces sommes.
--   * Tout est tracé : table reprises_historique sous le journal d'audit, baux.reprise_avant également.
-- Migration additive : aucune donnée existante n'est modifiée ; sans reprise, le comportement est celui d'avant.
-- Codes : GF330 mois non valable · GF331 solde hors limites · GF332 reprise déjà en place · GF333 rien à reprendre ·
--         GF334 période clôturée (déclaration) · GF335 reprise introuvable ou annulée · GF336 période clôturée (annulation) ·
--         GF337 paiement imputé sur le solde de reprise.
-- Retour arrière : supabase/retour/20261127000070_reprise_historique.sql
-- =============================================================================

alter table public.baux add column reprise_avant date;
comment on column public.baux.reprise_avant is
  'Premier jour du mois suivant le dernier mois « repris » : aucun loyer commençant avant cette date n''est généré. Null : comportement habituel.';

alter table public.echeances drop constraint echeances_nature_check;
alter table public.echeances add constraint echeances_nature_check check (nature in ('loyer', 'regularisation', 'remboursement', 'reprise'));

-- Une reprise par bail (une seule active à la fois) ---------------------------------------------------
create table public.reprises_historique (
  id                uuid primary key default gen_random_uuid(),
  organisation_id   uuid not null references public.organisations (id) on delete cascade,
  bail_id           uuid not null references public.baux (id) on delete cascade,
  origine           text not null check (origine in ('creation', 'declaration')),
  jusqu_au          date not null,
  avant             date not null,
  nb_echeances      integer not null default 0 check (nb_echeances >= 0),
  loyers_cents      bigint not null default 0 check (loyers_cents >= 0),
  encaisse_cents    bigint not null default 0 check (encaisse_cents >= 0),
  solde_cents       integer not null default 0 check (solde_cents between -99999999 and 99999999),
  echeance_solde_id uuid references public.echeances (id) on delete set null,
  ecriture_solde_id uuid references public.ecritures (id),
  created_by        uuid default auth.uid(),
  created_at        timestamptz not null default now(),
  annulee_le        timestamptz,
  annulee_par       uuid,
  annulation_motif  text,
  check (avant = jusqu_au + 1)
);
create unique index reprises_une_active_par_bail on public.reprises_historique (bail_id) where annulee_le is null;
create index reprises_organisation_idx on public.reprises_historique (organisation_id);
create trigger reprises_journal after insert or update or delete on public.reprises_historique
  for each row execute function private.journaliser();

-- Les loyers retirés à la déclaration, conservés tels quels pour pouvoir les rétablir.
create table public.echeances_reprises (
  reprise_id      uuid not null references public.reprises_historique (id) on delete cascade,
  echeance_id     uuid not null,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  bail_id         uuid not null references public.baux (id) on delete cascade,
  periode_debut   date not null,
  periode_fin     date not null,
  date_echeance   date not null,
  loyer_cents     integer not null,
  charges_cents   integer not null,
  nature          text not null,
  ecriture_id     uuid,
  created_at      timestamptz not null,
  restauree_le    timestamptz,
  primary key (reprise_id, echeance_id)
);
create index echeances_reprises_bail_idx on public.echeances_reprises (bail_id);

-- Outils --------------------------------------------------------------------------------------------------
create function private.fin_de_mois(p_date date) returns date
language sql immutable set search_path = '' as $$
  select (date_trunc('month', p_date) + interval '1 month - 1 day')::date
$$;

-- Écrit au grand livre le loyer d'une échéance, comme le fait la génération (compte du mandant sous mandat).
create function private.ecrire_echeance(p_echeance uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  e public.echeances; b public.baux; v_mandat uuid;
begin
  select * into e from public.echeances where id = p_echeance;
  select * into b from public.baux where id = e.bail_id;
  if e.id is null or e.ecriture_id is not null or b.est_demo or e.total_cents <= 0 then return; end if;
  v_mandat := private.mandat_du_bail(b.id);
  update public.echeances set ecriture_id = private.passer_ecriture(
    b.organisation_id, 'VT', e.date_echeance, 'Loyer du ' || to_char(e.periode_debut, 'DD/MM/YYYY') || ' au ' || to_char(e.periode_fin, 'DD/MM/YYYY'),
    jsonb_build_array(jsonb_build_object('compte', '411', 'debit', e.total_cents, 'tiers_type', 'locataire', 'tiers_id', b.id))
    || case when v_mandat is not null
         then jsonb_build_array(jsonb_build_object('compte', '404', 'credit', e.total_cents, 'tiers_type', 'proprietaire', 'tiers_id', v_mandat))
         else jsonb_build_array(jsonb_build_object('compte', '706', 'credit', e.loyer_cents), jsonb_build_object('compte', '708', 'credit', e.charges_cents)) end,
    'echeance', e.id) where id = e.id;
end $$;

-- Le solde de reprise : une échéance s'il est dû, un crédit s'il s'agit d'une avance. Écriture à-nouveau (journal AN).
create function private.poser_solde_reprise(p_reprise uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.reprises_historique; b public.baux; v_ech uuid; v_ecr uuid; v_date date;
begin
  select * into r from public.reprises_historique where id = p_reprise;
  select * into b from public.baux where id = r.bail_id;
  if r.solde_cents = 0 then return; end if;
  -- Daté du dernier jour réglé, sans jamais être placé dans le futur (reprise « à jour jusqu'à ce mois-ci »).
  v_date := least(r.jusqu_au, current_date);
  if r.solde_cents > 0 then
    insert into public.echeances (organisation_id, bail_id, periode_debut, periode_fin, date_echeance, loyer_cents, charges_cents, nature)
    values (r.organisation_id, r.bail_id, v_date, v_date, v_date, r.solde_cents, 0, 'reprise')
    returning id into v_ech;
  end if;
  if not b.est_demo then
    v_ecr := private.passer_ecriture(r.organisation_id, 'AN', v_date,
      'Solde de reprise au ' || to_char(v_date, 'DD/MM/YYYY') || case when r.solde_cents > 0 then ' (dû par le locataire)' else ' (avance du locataire)' end,
      case when r.solde_cents > 0
        then jsonb_build_array(jsonb_build_object('compte', '411', 'debit', r.solde_cents, 'tiers_type', 'locataire', 'tiers_id', b.id),
                               jsonb_build_object('compte', '467', 'credit', r.solde_cents))
        else jsonb_build_array(jsonb_build_object('compte', '467', 'debit', -r.solde_cents),
                               jsonb_build_object('compte', '411', 'credit', -r.solde_cents, 'tiers_type', 'locataire', 'tiers_id', b.id)) end,
      'reprise', r.id);
  end if;
  update public.reprises_historique set echeance_solde_id = v_ech, ecriture_solde_id = v_ecr where id = r.id;
end $$;

-- Génération des loyers : rien avant la date de reprise ---------------------------------------------------
create or replace function private.generer_echeances_bail(p_bail uuid, p_jusqua date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  b public.baux; m date; v_deb date; v_fin date; v_jours integer; v_mois integer; v_mandat uuid;
  v_loyer integer; v_charges integer; v_due date; v_id uuid; v_nb integer := 0;
begin
  select * into b from public.baux where id = p_bail;
  v_mandat := private.mandat_du_bail(p_bail);
  m := date_trunc('month', b.date_debut)::date;
  while m <= p_jusqua and (b.date_fin is null or m <= b.date_fin) loop
    v_deb := greatest(m, b.date_debut);
    -- Les loyers antérieurs à la reprise de l'historique ne sont pas appelés.
    if b.reprise_avant is null or v_deb >= b.reprise_avant then
      v_fin := least((m + interval '1 month - 1 day')::date, coalesce(b.date_fin, 'infinity'::date));
      v_mois := extract(day from (m + interval '1 month - 1 day'))::integer;
      v_jours := v_fin - v_deb + 1;
      v_loyer := round(b.loyer_cents::numeric * v_jours / v_mois);
      v_charges := round(b.charges_cents::numeric * v_jours / v_mois);
      v_due := case b.terme when 'a_echoir' then greatest(v_deb, m + (b.jour_echeance - 1))
                            else (m + interval '1 month')::date + (b.jour_echeance - 1) end;
      insert into public.echeances (organisation_id, bail_id, periode_debut, periode_fin, date_echeance, loyer_cents, charges_cents)
      values (b.organisation_id, b.id, v_deb, v_fin, v_due, v_loyer, v_charges)
      on conflict (bail_id, periode_debut, nature) do nothing returning id into v_id;
      if v_id is not null then
        v_nb := v_nb + 1;
        if not b.est_demo and v_loyer + v_charges > 0 then
          update public.echeances set ecriture_id = private.passer_ecriture(
            b.organisation_id, 'VT', v_due, 'Loyer du ' || to_char(v_deb, 'DD/MM/YYYY') || ' au ' || to_char(v_fin, 'DD/MM/YYYY'),
            jsonb_build_array(jsonb_build_object('compte', '411', 'debit', v_loyer + v_charges, 'tiers_type', 'locataire', 'tiers_id', b.id))
            || case when v_mandat is not null
                 then jsonb_build_array(jsonb_build_object('compte', '404', 'credit', v_loyer + v_charges, 'tiers_type', 'proprietaire', 'tiers_id', v_mandat))
                 else jsonb_build_array(jsonb_build_object('compte', '706', 'credit', v_loyer), jsonb_build_object('compte', '708', 'credit', v_charges)) end,
            'echeance', v_id) where id = v_id;
        end if;
      end if;
      v_id := null;
    end if;
    m := (m + interval '1 month')::date;
  end loop;
  return v_nb;
end $$;

-- Soldes : les avances de reprise sont imputées comme un trop-perçu ---------------------------------------
-- (colonnes inchangées : seule l'imputation tient compte du crédit de reprise)
create or replace view public.echeances_etat with (security_invoker = true) as
  with recu as (
    select bail_id, sum(montant_cents)::bigint as total from public.paiements where annule_le is null and objet = 'loyer' group by bail_id
  ), credit as (
    select bail_id, sum(-solde_cents)::bigint as total from public.reprises_historique where annulee_le is null and solde_cents < 0 group by bail_id
  ), calc as (
    select e.*, b.lot_id,
           greatest(0, least(e.total_cents::bigint,
             coalesce(r.total, 0) + coalesce(c.total, 0) - (sum(e.total_cents) over (partition by e.bail_id order by e.periode_debut, e.nature) - e.total_cents)))::integer as paye_cents
      from public.echeances e
      join public.baux b on b.id = e.bail_id
      left join recu r on r.bail_id = e.bail_id
      left join credit c on c.bail_id = e.bail_id
  )
  select calc.*, (total_cents - paye_cents) as reste_cents,
         case when total_cents - paye_cents <= 100 then 'paye'
              when paye_cents > 0 then 'partiel'
              when date_echeance < current_date then 'en_retard'
              else 'en_attente' end as statut,
         (total_cents - paye_cents > 100 and date_echeance < current_date) as en_retard
    from calc;

create or replace view public.baux_soldes with (security_invoker = true) as
  select b.id as bail_id, b.organisation_id,
         coalesce((select sum(total_cents) from public.echeances e where e.bail_id = b.id), 0)::bigint as appele_cents,
         coalesce((select sum(montant_cents) from public.paiements p where p.bail_id = b.id and p.annule_le is null and p.objet = 'loyer'), 0)::bigint as recu_cents,
         (coalesce((select sum(total_cents) from public.echeances e where e.bail_id = b.id), 0)
          - coalesce((select sum(montant_cents) from public.paiements p where p.bail_id = b.id and p.annule_le is null and p.objet = 'loyer'), 0)
          - coalesce((select sum(-solde_cents) from public.reprises_historique rh where rh.bail_id = b.id and rh.annulee_le is null and rh.solde_cents < 0), 0))::bigint as solde_cents
    from public.baux b;

-- Création d'un bail : option « reprise d'un bail en cours » --------------------------------------------------
-- p_bail peut porter « reprise » : { "jusqu_au": "AAAA-MM-JJ" (n'importe quel jour du dernier mois réglé), "solde_cents": 0 }
create or replace function public.creer_location(p_org uuid, p_lot uuid, p_locataire jsonb, p_bail jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_locataire uuid; v_bail uuid; v_demo boolean := coalesce(current_setting('gestion.exemple', true), '') = 'oui';
  v_rep jsonb := p_bail -> 'reprise'; v_debut date := (p_bail ->> 'date_debut')::date;
  v_jusqu date; v_avant date; v_solde integer := 0; v_reprise uuid;
begin
  if not private.peut_gerer(p_org) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if exists (select 1 from public.baux where lot_id = p_lot and statut = 'actif') then
    raise exception 'Ce logement a déjà un bail en cours. Terminez-le avant d''en créer un autre.' using errcode = 'GF021';
  end if;
  -- Reprise de l'historique : le mois « à jour jusqu'au » et le solde à cette date.
  if jsonb_typeof(v_rep) = 'object' and nullif(v_rep ->> 'jusqu_au', '') is not null then
    v_jusqu := private.fin_de_mois((v_rep ->> 'jusqu_au')::date);
    v_avant := v_jusqu + 1;
    v_solde := coalesce(nullif(v_rep ->> 'solde_cents', '')::integer, 0);
    if v_jusqu > private.fin_de_mois(current_date) then
      raise exception 'Le mois « à jour jusqu''au » ne peut pas être dans le futur.' using errcode = 'GF330';
    end if;
    if v_jusqu < private.fin_de_mois(v_debut) then
      raise exception 'Le mois « à jour jusqu''au » précède l''entrée du locataire : il n''y a rien à reprendre.' using errcode = 'GF330';
    end if;
    if v_solde not between -99999999 and 99999999 then
      raise exception 'Le solde de reprise doit rester inférieur à un million d''euros.' using errcode = 'GF331';
    end if;
    -- Seul un solde de reprise s'écrit au grand livre à cette date.
    if v_solde <> 0 and private.periode_fermee(p_org, least(v_jusqu, current_date)) then
      raise exception 'La période comptable du % est clôturée : le solde de reprise ne peut pas y être écrit.', to_char(least(v_jusqu, current_date), 'DD/MM/YYYY') using errcode = 'GF334';
    end if;
  end if;
  if p_locataire ? 'id' then
    select id into v_locataire from public.locataires where id = (p_locataire ->> 'id')::uuid and organisation_id = p_org;
    if v_locataire is null then
      raise exception 'Locataire introuvable.' using errcode = 'GF021';
    end if;
  else
    insert into public.locataires (organisation_id, civilite, prenom, nom, email, telephone, est_demo)
    values (p_org, p_locataire ->> 'civilite', coalesce(trim(p_locataire ->> 'prenom'), ''), trim(p_locataire ->> 'nom'),
            nullif(trim(p_locataire ->> 'email'), ''), nullif(trim(p_locataire ->> 'telephone'), ''), v_demo)
    returning id into v_locataire;
  end if;
  insert into public.baux (organisation_id, lot_id, type, date_debut, loyer_cents, charges_cents, mode_charges,
                           jour_echeance, terme, depot_garantie_cents, est_demo, reprise_avant)
  values (p_org, p_lot, (p_bail ->> 'type')::public.bail_type, v_debut,
          (p_bail ->> 'loyer_cents')::integer, coalesce((p_bail ->> 'charges_cents')::integer, 0),
          coalesce((p_bail ->> 'mode_charges')::public.charges_mode, 'provision'),
          coalesce((p_bail ->> 'jour_echeance')::integer, 1), coalesce((p_bail ->> 'terme')::public.terme, 'a_echoir'),
          coalesce((p_bail ->> 'depot_garantie_cents')::integer, 0), v_demo, v_avant)
  returning id into v_bail;
  insert into public.bail_parties (bail_id, locataire_id, organisation_id) values (v_bail, v_locataire, p_org);
  perform private.generer_echeances_bail(v_bail, current_date + 14);
  if v_avant is not null then
    insert into public.reprises_historique (organisation_id, bail_id, origine, jusqu_au, avant, nb_echeances, solde_cents)
    values (p_org, v_bail, 'creation', v_jusqu, v_avant,
            ((extract(year from v_jusqu) - extract(year from v_debut)) * 12 + extract(month from v_jusqu) - extract(month from v_debut) + 1)::integer, v_solde)
    returning id into v_reprise;
    perform private.poser_solde_reprise(v_reprise);
  end if;
  return v_bail;
end $$;

-- Une erreur de saisie se supprime tant que le bail n'a aucun paiement : l'écriture du solde de reprise est contrepassée aussi.
create or replace function public.supprimer_bail(p_bail uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b public.baux; e record;
begin
  select * into b from public.baux where id = p_bail for update;
  if b.id is null or not private.peut_gerer(b.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if exists (select 1 from public.paiements where bail_id = p_bail) then
    raise exception 'Ce bail a des paiements : il ne se supprime pas, il se termine.' using errcode = 'GF021';
  end if;
  for e in select ecriture_id from public.echeances where bail_id = p_bail and ecriture_id is not null loop
    perform private.contrepasser_systeme(e.ecriture_id, current_date, 'Bail supprimé (erreur de saisie)');
  end loop;
  for e in select ecriture_solde_id as ecriture_id from public.reprises_historique where bail_id = p_bail and annulee_le is null and ecriture_solde_id is not null loop
    perform private.contrepasser_systeme(e.ecriture_id, current_date, 'Bail supprimé (erreur de saisie)');
  end loop;
  delete from public.baux where id = p_bail;
end $$;

-- Récapitulatif de la déclaration (affiché avant la confirmation) ---------------------------------------------
create function public.apercu_reprise(p_bail uuid, p_jusqu_au date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b public.baux; v_jusqu date; v_n integer; v_total bigint; v_paye bigint; v_premier date; v_dernier date; v_recu bigint;
begin
  select * into b from public.baux where id = p_bail;
  if b.id is null or not private.peut_lire(b.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if p_jusqu_au is null then
    raise exception 'Choisissez le mois jusqu''auquel le locataire est à jour.' using errcode = 'GF330';
  end if;
  v_jusqu := private.fin_de_mois(p_jusqu_au);
  select count(*), coalesce(sum(total_cents), 0), coalesce(sum(paye_cents), 0), min(periode_debut), max(periode_fin)
    into v_n, v_total, v_paye, v_premier, v_dernier
    from public.echeances_etat where bail_id = p_bail and nature = 'loyer' and periode_debut <= v_jusqu;
  select coalesce(sum(montant_cents), 0) into v_recu from public.paiements where bail_id = p_bail and annule_le is null and objet = 'loyer';
  return jsonb_build_object('jusqu_au', v_jusqu, 'nb_echeances', v_n, 'total_cents', v_total, 'dont_encaisse_cents', v_paye,
    'premier', v_premier, 'dernier', v_dernier, 'encaisse_total_cents', v_recu,
    'reprise_active', exists (select 1 from public.reprises_historique where bail_id = p_bail and annulee_le is null),
    'mois_valable', v_jusqu <= private.fin_de_mois(current_date) and v_jusqu >= private.fin_de_mois(b.date_debut));
end $$;

-- Déclarer les loyers antérieurs comme réglés avant la gestion ----------------------------------------------------
create function public.declarer_loyers_repris(p_bail uuid, p_jusqu_au date, p_solde_cents integer default 0) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b public.baux; e public.echeances; v_jusqu date; v_avant date; v_id uuid; v_n integer := 0; v_total bigint := 0; v_paye bigint;
  v_solde integer := coalesce(p_solde_cents, 0);
begin
  select * into b from public.baux where id = p_bail for update;
  if b.id is null or not private.peut_gerer(b.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if p_jusqu_au is null then
    raise exception 'Choisissez le mois jusqu''auquel le locataire est à jour.' using errcode = 'GF330';
  end if;
  v_jusqu := private.fin_de_mois(p_jusqu_au);
  v_avant := v_jusqu + 1;
  if v_jusqu > private.fin_de_mois(current_date) then
    raise exception 'Le mois « à jour jusqu''au » ne peut pas être dans le futur.' using errcode = 'GF330';
  end if;
  if v_jusqu < private.fin_de_mois(b.date_debut) then
    raise exception 'Le mois « à jour jusqu''au » précède l''entrée du locataire : il n''y a rien à reprendre.' using errcode = 'GF330';
  end if;
  if v_solde not between -99999999 and 99999999 then
    raise exception 'Le solde de reprise doit rester inférieur à un million d''euros.' using errcode = 'GF331';
  end if;
  if exists (select 1 from public.reprises_historique where bail_id = p_bail and annulee_le is null) then
    raise exception 'Une reprise d''historique est déjà en place sur cette location : annulez-la avant d''en déclarer une autre.' using errcode = 'GF332';
  end if;
  if private.periode_fermee(b.organisation_id, current_date) or (v_solde <> 0 and private.periode_fermee(b.organisation_id, least(v_jusqu, current_date))) then
    raise exception 'Une période comptable clôturée empêche cette opération : les écritures des loyers repris ne peuvent pas être contrepassées.' using errcode = 'GF334';
  end if;
  select count(*), coalesce(sum(total_cents), 0), coalesce(sum(paye_cents), 0) into v_n, v_total, v_paye
    from public.echeances_etat where bail_id = p_bail and nature = 'loyer' and periode_debut < v_avant;
  if v_n = 0 and v_solde = 0 then
    raise exception 'Aucun loyer de cette location ne précède cette date : il n''y a rien à reprendre.' using errcode = 'GF333';
  end if;

  insert into public.reprises_historique (organisation_id, bail_id, origine, jusqu_au, avant, nb_echeances, loyers_cents, encaisse_cents, solde_cents)
  values (b.organisation_id, b.id, 'declaration', v_jusqu, v_avant, v_n, v_total, v_paye, v_solde)
  returning id into v_id;
  for e in select * from public.echeances where bail_id = p_bail and nature = 'loyer' and periode_debut < v_avant order by periode_debut loop
    insert into public.echeances_reprises (reprise_id, echeance_id, organisation_id, bail_id, periode_debut, periode_fin, date_echeance,
                                           loyer_cents, charges_cents, nature, ecriture_id, created_at)
    values (v_id, e.id, e.organisation_id, e.bail_id, e.periode_debut, e.periode_fin, e.date_echeance, e.loyer_cents, e.charges_cents, e.nature, e.ecriture_id, e.created_at);
    if e.ecriture_id is not null then
      perform private.contrepasser_systeme(e.ecriture_id, current_date,
        'Reprise de l''historique : loyer du ' || to_char(e.periode_debut, 'DD/MM/YYYY') || ' au ' || to_char(e.periode_fin, 'DD/MM/YYYY') || ' réglé avant la gestion');
    end if;
    delete from public.echeances where id = e.id;
  end loop;
  update public.baux set reprise_avant = v_avant where id = b.id;
  perform private.poser_solde_reprise(v_id);
  return v_id;
end $$;

-- Annuler la reprise : les loyers reviennent (nouvelle écriture), le solde de reprise est retiré --------------------
create function public.annuler_reprise(p_reprise uuid, p_motif text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.reprises_historique; b public.baux; a public.echeances_reprises; v_min date; v_max date;
begin
  select * into r from public.reprises_historique where id = p_reprise for update;
  if r.id is null or not private.peut_gerer(r.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if r.annulee_le is not null then
    raise exception 'Cette reprise d''historique est déjà annulée.' using errcode = 'GF335';
  end if;
  select * into b from public.baux where id = r.bail_id for update;
  -- Une période clôturée interdit de réécrire les loyers à leur date d'origine : on ne rouvre jamais une période.
  select least(b.date_debut, coalesce(min(date_echeance), b.date_debut)) into v_min from public.echeances_reprises where reprise_id = r.id and restauree_le is null;
  v_max := r.avant + 28;
  if private.periode_fermee(r.organisation_id, current_date) or exists (
       select 1 from public.periodes p where p.organisation_id = r.organisation_id and p.statut = 'cloturee'
          and daterange(p.debut, p.fin, '[]') && daterange(v_min, v_max, '[]')) then
    raise exception 'Une période comptable clôturée couvre ces loyers : l''annulation n''est plus possible. Contactez votre comptable.' using errcode = 'GF336';
  end if;
  if r.echeance_solde_id is not null and exists (select 1 from public.echeances_etat where id = r.echeance_solde_id and paye_cents > 0) then
    raise exception 'Un paiement est déjà imputé sur le solde de reprise : annulez d''abord ce paiement.' using errcode = 'GF337';
  end if;

  if r.ecriture_solde_id is not null then
    perform private.contrepasser_systeme(r.ecriture_solde_id, current_date, 'Annulation du solde de reprise au ' || to_char(r.jusqu_au, 'DD/MM/YYYY'));
  end if;
  if r.echeance_solde_id is not null then
    delete from public.echeances where id = r.echeance_solde_id;
  end if;
  update public.reprises_historique set annulee_le = now(), annulee_par = (select auth.uid()), annulation_motif = nullif(trim(p_motif), '') where id = r.id;
  update public.baux set reprise_avant = null where id = b.id;
  -- Les loyers retirés à la déclaration reviennent tels qu'ils étaient, avec une nouvelle écriture.
  for a in select * from public.echeances_reprises where reprise_id = r.id and restauree_le is null order by periode_debut loop
    insert into public.echeances (id, organisation_id, bail_id, periode_debut, periode_fin, date_echeance, loyer_cents, charges_cents, nature, created_at)
    values (a.echeance_id, a.organisation_id, a.bail_id, a.periode_debut, a.periode_fin, a.date_echeance, a.loyer_cents, a.charges_cents, a.nature, a.created_at)
    on conflict (bail_id, periode_debut, nature) do nothing;
    perform private.ecrire_echeance(a.echeance_id);
    update public.echeances_reprises set restauree_le = now() where reprise_id = a.reprise_id and echeance_id = a.echeance_id;
  end loop;
  -- Reprise faite à la création : les loyers jamais générés le sont maintenant.
  perform private.generer_echeances_bail(b.id, current_date + 14);
end $$;

-- Accès ---------------------------------------------------------------------------------------------------------
alter table public.reprises_historique enable row level security;
alter table public.echeances_reprises enable row level security;
revoke all on public.reprises_historique, public.echeances_reprises from anon, authenticated;
grant select on public.reprises_historique, public.echeances_reprises to authenticated;
grant all on public.reprises_historique, public.echeances_reprises to service_role;
create policy reprises_lecture on public.reprises_historique for select to authenticated using (private.peut_lire(organisation_id));
create policy echeances_reprises_lecture on public.echeances_reprises for select to authenticated using (private.peut_lire(organisation_id));

revoke execute on function public.apercu_reprise(uuid, date), public.declarer_loyers_repris(uuid, date, integer), public.annuler_reprise(uuid, text) from public, anon;
grant execute on function public.apercu_reprise(uuid, date), public.declarer_loyers_repris(uuid, date, integer), public.annuler_reprise(uuid, text) to authenticated, service_role;
