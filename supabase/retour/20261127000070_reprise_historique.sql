-- Retour arrière de 20261127000070_reprise_historique.sql : jamais joué au démarrage, à lancer à la main (psql),
-- la migration 71 ayant été retirée avant (supabase/retour/20261127000071_*.sql).
-- Refuse de s'exécuter tant qu'une reprise d'historique est active : les loyers repris seraient perdus.
-- Annulez-les d'abord dans l'application (fiche location).
do $$
begin
  if exists (select 1 from public.reprises_historique where annulee_le is null) then
    raise exception 'Retour impossible : des reprises d''historique sont actives. Annulez-les (fiche location) avant de revenir en arrière.';
  end if;
end $$;

-- Les vues reviennent à leur définition d'avant (migration 7) -------------------------------------------------
create or replace view public.echeances_etat with (security_invoker = true) as
  with recu as (
    select bail_id, sum(montant_cents)::bigint as total from public.paiements where annule_le is null and objet = 'loyer' group by bail_id
  ), calc as (
    select e.*, b.lot_id,
           greatest(0, least(e.total_cents::bigint,
             coalesce(r.total, 0) - (sum(e.total_cents) over (partition by e.bail_id order by e.periode_debut, e.nature) - e.total_cents)))::integer as paye_cents
      from public.echeances e
      join public.baux b on b.id = e.bail_id
      left join recu r on r.bail_id = e.bail_id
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
          - coalesce((select sum(montant_cents) from public.paiements p where p.bail_id = b.id and p.annule_le is null and p.objet = 'loyer'), 0))::bigint as solde_cents
    from public.baux b;

-- Les fonctions reviennent à leur version d'avant -------------------------------------------------------------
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
    m := (m + interval '1 month')::date;
  end loop;
  return v_nb;
end $$;

create or replace function public.creer_location(p_org uuid, p_lot uuid, p_locataire jsonb, p_bail jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_locataire uuid; v_bail uuid; v_demo boolean := coalesce(current_setting('gestion.exemple', true), '') = 'oui';
begin
  if not private.peut_gerer(p_org) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if exists (select 1 from public.baux where lot_id = p_lot and statut = 'actif') then
    raise exception 'Ce logement a déjà un bail en cours. Terminez-le avant d''en créer un autre.' using errcode = 'GF021';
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
                           jour_echeance, terme, depot_garantie_cents, est_demo)
  values (p_org, p_lot, (p_bail ->> 'type')::public.bail_type, (p_bail ->> 'date_debut')::date,
          (p_bail ->> 'loyer_cents')::integer, coalesce((p_bail ->> 'charges_cents')::integer, 0),
          coalesce((p_bail ->> 'mode_charges')::public.charges_mode, 'provision'),
          coalesce((p_bail ->> 'jour_echeance')::integer, 1), coalesce((p_bail ->> 'terme')::public.terme, 'a_echoir'),
          coalesce((p_bail ->> 'depot_garantie_cents')::integer, 0), v_demo)
  returning id into v_bail;
  insert into public.bail_parties (bail_id, locataire_id, organisation_id) values (v_bail, v_locataire, p_org);
  perform private.generer_echeances_bail(v_bail, current_date + 14);
  return v_bail;
end $$;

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
  delete from public.baux where id = p_bail;
end $$;

drop function public.apercu_reprise(uuid, date), public.declarer_loyers_repris(uuid, date, integer), public.annuler_reprise(uuid, text);
drop function private.poser_solde_reprise(uuid), private.ecrire_echeance(uuid), private.fin_de_mois(date);

delete from public.echeances where nature = 'reprise';
alter table public.echeances drop constraint echeances_nature_check;
alter table public.echeances add constraint echeances_nature_check check (nature in ('loyer', 'regularisation', 'remboursement'));

drop table public.echeances_reprises;
drop table public.reprises_historique;
alter table public.baux drop column reprise_avant;
