-- =============================================================================
-- GLI : marge de l'agence (édition Pro).
-- -----------------------------------------------------------------------------
-- Le contrat porte, en plus du taux de l'assureur, une marge en points de pourcentage du loyer charges comprises. Pour chaque logement sous
-- mandat : le propriétaire est FACTURÉ (taux + marge), l'assureur est PAYÉ au taux du contrat (le bordereau mensuel n'affiche jamais la marge).
-- Un logement de l'agence elle-même n'a pas de marge. La marge est constatée en 7062 ; elle sort des fonds mandants au paiement de la cotisation.
-- Le compte rendu de gestion déduit ce que le propriétaire supporte (cotisation + marge). Changer la marge ne touche jamais une cotisation déjà établie.
-- À VALIDER avec l'expert-comptable (TVA sur la marge) et le juriste (statut d'intermédiaire d'assurance, mention au mandat). Code : GF060.
-- =============================================================================

alter table public.contrats_gli add column marge_taux numeric(5, 3) not null default 0 check (marge_taux >= 0 and taux + marge_taux <= 15);
alter table public.cotisations_gli add column facture_cents integer, add column marge_cents integer not null default 0;
update public.cotisations_gli set facture_cents = total_cents where facture_cents is null;
alter table public.cotisations_gli alter column facture_cents set not null;

drop function public.creer_contrat_gli(uuid, text, text, numeric, date);
create function public.creer_contrat_gli(p_org uuid, p_assureur text, p_numero text, p_taux numeric, p_date_debut date, p_marge numeric default 0) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  perform private.exiger_fonctionnalite(p_org, 'assurances_pour_compte');
  if p_taux is null or p_taux <= 0 or p_taux > 10 then
    raise exception 'Le taux de cotisation se situe entre 0 et 10 %% du loyer charges comprises.' using errcode = 'GF060';
  end if;
  if coalesce(p_marge, 0) < 0 or p_taux + coalesce(p_marge, 0) > 15 then
    raise exception 'La marge ne peut pas être négative, et le taux facturé (cotisation et marge) ne peut pas dépasser 15 %%.' using errcode = 'GF060';
  end if;
  insert into public.contrats_gli (organisation_id, assureur, numero, taux, date_debut, marge_taux)
  values (p_org, trim(p_assureur), trim(p_numero), p_taux, p_date_debut, coalesce(p_marge, 0)) returning id into v_id;
  return v_id;
end $$;

-- Change la marge pour les cotisations à venir : celles déjà établies gardent la leur.
create function public.regler_marge_gli(p_contrat uuid, p_marge numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.contrats_gli;
begin
  select * into c from public.contrats_gli where id = p_contrat for update;
  if c.id is null or not private.peut_gerer(c.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  perform private.exiger_fonctionnalite(c.organisation_id, 'assurances_pour_compte');
  if coalesce(p_marge, 0) < 0 or c.taux + coalesce(p_marge, 0) > 15 then
    raise exception 'La marge ne peut pas être négative, et le taux facturé (cotisation et marge) ne peut pas dépasser 15 %%.' using errcode = 'GF060';
  end if;
  update public.contrats_gli set marge_taux = coalesce(p_marge, 0) where id = p_contrat;
end $$;

create or replace function public.simuler_cotisation_gli(p_contrat uuid, p_mois date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c public.contrats_gli; v_mois date := date_trunc('month', p_mois)::date; v_lignes jsonb;
begin
  select * into c from public.contrats_gli where id = p_contrat;
  if c.id is null or not private.peut_lire(c.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  perform private.exiger_fonctionnalite(c.organisation_id, 'assurances_pour_compte');
  select coalesce(jsonb_agg(jsonb_build_object('bail_id', b.id, 'lot', l.designation, 'mandat_id', l.mandat_id,
           'locataire', (select string_agg(trim(lo.prenom || ' ' || lo.nom), ' et ') from public.bail_parties bp join public.locataires lo on lo.id = bp.locataire_id where bp.bail_id = b.id),
           'assiette_cents', e.total_cents, 'cotisation_cents', round(e.total_cents * c.taux / 100)::integer,
           -- Facturé au propriétaire : cotisation + marge de l'agence. Un logement de l'agence elle-même n'a pas de marge à se facturer.
           'facture_cents', case when l.mandat_id is null then round(e.total_cents * c.taux / 100)::integer else round(e.total_cents * (c.taux + c.marge_taux) / 100)::integer end,
           'marge_cents', case when l.mandat_id is null then 0 else round(e.total_cents * (c.taux + c.marge_taux) / 100)::integer - round(e.total_cents * c.taux / 100)::integer end) order by l.designation), '[]'::jsonb)
    into v_lignes
    from public.adhesions_gli a
    join public.baux b on b.id = a.bail_id and not b.est_demo
    join public.lots l on l.id = b.lot_id
    join public.echeances e on e.bail_id = b.id and e.nature = 'loyer' and date_trunc('month', e.periode_debut) = v_mois and e.total_cents > 0
   where a.contrat_id = p_contrat and a.date_adhesion <= (v_mois + interval '1 month - 1 day')::date and (a.date_fin is null or a.date_fin >= (v_mois + interval '1 month - 1 day')::date);
  return jsonb_build_object('mois', v_mois, 'taux', c.taux, 'lignes', v_lignes, 'nb', jsonb_array_length(v_lignes),
    'assiette_cents', (select coalesce(sum((x ->> 'assiette_cents')::bigint), 0) from jsonb_array_elements(v_lignes) x),
    'total_cents', (select coalesce(sum((x ->> 'cotisation_cents')::bigint), 0) from jsonb_array_elements(v_lignes) x),
    'marge_taux', c.marge_taux,
    'facture_cents', (select coalesce(sum((x ->> 'facture_cents')::bigint), 0) from jsonb_array_elements(v_lignes) x),
    'marge_cents', (select coalesce(sum((x ->> 'marge_cents')::bigint), 0) from jsonb_array_elements(v_lignes) x));
end $$;

create or replace function public.valider_cotisation_gli(p_contrat uuid, p_mois date) returns uuid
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
  insert into public.cotisations_gli (organisation_id, contrat_id, mois, nb, assiette_cents, total_cents, facture_cents, marge_cents, detail, created_by)
  values (c.organisation_id, c.id, v_mois, (s ->> 'nb')::integer, (s ->> 'assiette_cents')::bigint, (s ->> 'total_cents')::integer,
          (s ->> 'facture_cents')::integer, (s ->> 'marge_cents')::integer,
          jsonb_build_object('lignes', s -> 'lignes', 'taux', c.taux, 'marge_taux', c.marge_taux), (select auth.uid())) returning id into v_id;
  -- Une ligne au débit de chaque propriétaire concerné ; le reste est une charge d'assurance de l'agence.
  select coalesce(jsonb_agg(jsonb_build_object('compte', '404', 'debit', somme, 'tiers_type', 'proprietaire', 'tiers_id', mandat)), '[]'::jsonb) into v_lignes
    from (select x ->> 'mandat_id' as mandat, sum((x ->> 'facture_cents')::integer) as somme
            from jsonb_array_elements(s -> 'lignes') x where x ->> 'mandat_id' is not null group by 1) m;
  select coalesce(sum((x ->> 'cotisation_cents')::integer), 0) into v_agence from jsonb_array_elements(s -> 'lignes') x where x ->> 'mandat_id' is null;
  -- Compte des frais de gestion de l'assurance : créé au premier besoin.
  insert into public.comptes (organisation_id, numero, libelle, nature, est_systeme) values (c.organisation_id, '7062', 'Frais de gestion de l''assurance loyers impayés', 'produit', true) on conflict (organisation_id, numero) do nothing;
  update public.cotisations_gli set ecriture_id = private.passer_ecriture(c.organisation_id, 'OD', (v_mois + interval '1 month - 1 day')::date,
      'Cotisation GLI ' || to_char(v_mois, 'MM/YYYY') || ', ' || c.assureur,
      v_lignes || jsonb_build_array(jsonb_build_object('compte', '616', 'debit', v_agence), jsonb_build_object('compte', '401', 'credit', (s ->> 'total_cents')::integer))
        || case when (s ->> 'marge_cents')::integer > 0 then jsonb_build_array(jsonb_build_object('compte', '7062', 'credit', (s ->> 'marge_cents')::integer)) else '[]'::jsonb end,
      'cotisation_gli', v_id) where id = v_id;
  return v_id;
end $$;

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
  -- Ce que le propriétaire supporte : la cotisation et, le cas échéant, les frais de gestion de l'assurance (avant la migration 43 : la cotisation seule).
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

-- Paiement à l'assureur : le MONTANT DU CONTRAT, sans la marge. La marge, déjà facturée aux propriétaires, passe des fonds mandants au compte de l'agence.
create or replace function public.payer_cotisation_gli(p_cotisation uuid, p_date date) returns void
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
                             jsonb_build_object('compte', '5121', 'credit', v_mandants + k.marge_cents),
                             jsonb_build_object('compte', '512', 'credit', k.total_cents - v_mandants))
             || case when k.marge_cents > 0 then jsonb_build_array(jsonb_build_object('compte', '512', 'debit', k.marge_cents)) else '[]'::jsonb end, 'paiement_gli', k.id)
   where id = p_cotisation;
end $$;

revoke execute on function public.creer_contrat_gli(uuid, text, text, numeric, date, numeric), public.regler_marge_gli(uuid, numeric) from public, anon;
grant execute on function public.creer_contrat_gli(uuid, text, text, numeric, date, numeric), public.regler_marge_gli(uuid, numeric) to authenticated, service_role;
