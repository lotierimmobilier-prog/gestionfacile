-- =============================================================================
-- Régularisation des charges : prorata sur la période d'occupation du locataire.
-- -----------------------------------------------------------------------------
-- Les charges récupérables payées sur la période régularisée sont proratisées sur ce que le locataire a occupé du logement dans cette période :
-- un bail commencé le 1er septembre, régularisé sur l'année civile, supporte 4/12 des charges de l'année (et non leur totalité), comme il n'a
-- appelé que 4 mois de provisions. Le décompte se fait en mois : chaque mois civil compte pour (jours concernés ÷ jours du mois), ce qui rend
-- 4/12 exactement pour des mois entiers et reste juste pour un mois entamé (même méthode que le prorata du premier et du dernier loyer).
-- Le détail (charges totales, période d'occupation, mois occupés sur mois de la période) est conservé avec la régularisation pour l'écran
-- et pour le document remis au locataire. Les régularisations déjà enregistrées gardent leurs chiffres (colonnes de détail vides). Code : GF031.
-- =============================================================================

alter table public.regularisations
  add column charges_totales_cents integer,
  add column occupation_debut      date,
  add column occupation_fin        date,
  add column mois_occupes          numeric(8, 4),
  add column mois_periode          numeric(8, 4);

-- Nombre de mois (fractionnaire) couverts par une période : chaque mois civil pèse jours concernés ÷ jours du mois.
create function private.mois_de_periode(p_debut date, p_fin date) returns numeric
language sql immutable set search_path = '' as $$
  select coalesce(sum((least(p_fin, (m + interval '1 month - 1 day')::date) - greatest(p_debut, m::date) + 1)::numeric
                      / ((m + interval '1 month')::date - m::date)), 0)
    from generate_series(date_trunc('month', p_debut)::date, date_trunc('month', p_fin)::date, interval '1 month') as g(m)
$$;

create or replace function public.simuler_regularisation(p_bail uuid, p_debut date, p_fin date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b public.baux; v_total bigint; v_charges bigint; v_provisions bigint; v_nb integer;
  v_occ_debut date; v_occ_fin date; v_mois_periode numeric; v_mois_occupes numeric;
begin
  select * into b from public.baux where id = p_bail;
  if b.id is null or not private.peut_lire(b.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if p_debut is null or p_fin is null or p_fin < p_debut then
    raise exception 'La période de régularisation n''est pas valable.' using errcode = 'GF031';
  end if;
  if b.mode_charges = 'forfait' then
    raise exception 'Ce bail prévoit un forfait de charges : il ne se régularise pas.' using errcode = 'GF031';
  end if;
  if exists (select 1 from public.regularisations r where r.bail_id = p_bail and r.annulee_le is null
              and daterange(r.periode_debut, r.periode_fin, '[]') && daterange(p_debut, p_fin, '[]')) then
    raise exception 'Une régularisation couvre déjà tout ou partie de cette période.' using errcode = 'GF031';
  end if;
  -- Ce que le locataire a occupé dans la période régularisée.
  v_occ_debut := greatest(b.date_debut, p_debut);
  v_occ_fin := least(coalesce(b.date_fin, p_fin), p_fin);
  if v_occ_fin < v_occ_debut then
    raise exception 'Le locataire n''occupait pas le logement sur cette période : il n''y a rien à régulariser.' using errcode = 'GF031';
  end if;
  v_mois_periode := private.mois_de_periode(p_debut, p_fin);
  v_mois_occupes := private.mois_de_periode(v_occ_debut, v_occ_fin);
  select coalesce(sum(montant_cents), 0), count(*) into v_total, v_nb from public.depenses
   where lot_id = b.lot_id and recuperable and annulee_le is null and date_paiement between p_debut and p_fin;
  v_charges := round(v_total * v_mois_occupes / v_mois_periode);
  select coalesce(sum(charges_cents), 0) into v_provisions from public.echeances
   where bail_id = p_bail and nature = 'loyer' and periode_debut between p_debut and p_fin;
  return jsonb_build_object('charges_totales_cents', v_total, 'charges_reelles_cents', v_charges, 'provisions_cents', v_provisions,
                            'solde_cents', v_charges - v_provisions, 'depenses', v_nb,
                            'occupation_debut', v_occ_debut, 'occupation_fin', v_occ_fin,
                            'mois_occupes', round(v_mois_occupes, 4), 'mois_periode', round(v_mois_periode, 4));
end $$;

create or replace function public.appliquer_regularisation(p_bail uuid, p_debut date, p_fin date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b public.baux; s jsonb; v_solde integer; v_id uuid; v_echeance uuid; v_paiement uuid; v_ecriture uuid;
  v_libelle text := 'Régularisation des charges du ' || to_char(p_debut, 'DD/MM/YYYY') || ' au ' || to_char(p_fin, 'DD/MM/YYYY');
begin
  select * into b from public.baux where id = p_bail for update;
  if b.id is null or not private.peut_gerer(b.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  s := public.simuler_regularisation(p_bail, p_debut, p_fin);
  v_solde := (s ->> 'solde_cents')::integer;
  insert into public.regularisations (organisation_id, bail_id, periode_debut, periode_fin, charges_reelles_cents, provisions_cents, solde_cents, created_by,
                                      charges_totales_cents, occupation_debut, occupation_fin, mois_occupes, mois_periode)
  values (b.organisation_id, b.id, p_debut, p_fin, (s ->> 'charges_reelles_cents')::integer, (s ->> 'provisions_cents')::integer, v_solde, (select auth.uid()),
          (s ->> 'charges_totales_cents')::integer, (s ->> 'occupation_debut')::date, (s ->> 'occupation_fin')::date,
          (s ->> 'mois_occupes')::numeric, (s ->> 'mois_periode')::numeric)
  returning id into v_id;
  if v_solde > 0 then
    -- Complément : une échéance de régularisation, due aujourd'hui.
    v_ecriture := private.passer_ecriture(b.organisation_id, 'VT', current_date, v_libelle, jsonb_build_array(
      jsonb_build_object('compte', '411', 'debit', v_solde, 'tiers_type', 'locataire', 'tiers_id', b.id),
      jsonb_build_object('compte', '708', 'credit', v_solde)), 'regularisation', v_id);
    insert into public.echeances (organisation_id, bail_id, periode_debut, periode_fin, date_echeance, loyer_cents, charges_cents, nature, ecriture_id)
    values (b.organisation_id, b.id, current_date, current_date, current_date, 0, v_solde, 'regularisation', v_ecriture)
    returning id into v_echeance;
  elsif v_solde < 0 then
    -- Trop-perçu : crédité au locataire, il vient en déduction de ses prochains loyers.
    v_ecriture := private.passer_ecriture(b.organisation_id, 'OD', current_date, v_libelle, jsonb_build_array(
      jsonb_build_object('compte', '708', 'debit', -v_solde),
      jsonb_build_object('compte', '411', 'credit', -v_solde, 'tiers_type', 'locataire', 'tiers_id', b.id)), 'regularisation', v_id);
    insert into public.paiements (organisation_id, bail_id, date_paiement, montant_cents, mode, payeur, note, origine, ecriture_id, created_by)
    values (b.organisation_id, b.id, current_date, -v_solde, 'autre', 'autre', 'Trop-perçu de charges', 'regularisation', v_ecriture, (select auth.uid()))
    returning id into v_paiement;
  end if;
  update public.regularisations set echeance_id = v_echeance, paiement_id = v_paiement, ecriture_id = v_ecriture where id = v_id;
  return v_id;
end $$;
