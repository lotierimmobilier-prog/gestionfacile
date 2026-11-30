-- Lot D (CRG) : les scripts de retour arrière (supabase/retour/) défont les migrations 73 et 74 sans toucher aux données d'avant,
-- et les migrations se rejouent ensuite : migration → retour → migration, dans une transaction annulée à la fin.
create function t.loc(p_lot text, p_debut date, p_loyer int, p_charges int) returns uuid language sql as $$
  select public.creer_location(t.id('org_chloe'), t.id(p_lot), jsonb_build_object('nom', 'Locataire ' || p_lot),
    jsonb_build_object('type', 'vide', 'date_debut', p_debut, 'loyer_cents', p_loyer, 'charges_cents', p_charges, 'depot_garantie_cents', p_loyer)) $$;
create function t.mois(p int) returns date language sql stable as $$ select (date_trunc('month', current_date) + make_interval(months => p))::date $$;
grant execute on all functions in schema t to authenticated;

select t.connecter(t.id('chloe'));
insert into t.ids select 'org_chloe', public.creer_organisation('Agence Chloé', 'agence');
insert into t.ids select 'prop', public.creer_proprietaire(t.id('org_chloe'), '{"prenom":"Paul","nom":"Dupont","email":"paul@exemple.test"}');
insert into t.ids select 'm_ancien', public.creer_mandat(t.id('prop'), current_date - 400, 7.00, 20.00);
insert into t.ids select 'm_h', public.creer_mandat_avec_options(t.id('prop'), current_date - 400, 7.00, 20.00, 'hors_charges', 'agence');
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_chloe'), 'Lot 1'), (t.id('org_chloe'), 'Lot 2') returning id, designation)
insert into t.ids select 'lot_' || right(designation, 1), id from l;
select public.rattacher_lot(t.id('lot_1'), t.id('m_ancien')), public.rattacher_lot(t.id('lot_2'), t.id('m_h'));
insert into t.ids select 'b1', t.loc('lot_1', t.mois(-1), 80000, 6000);
insert into t.ids select 'b2', t.loc('lot_2', t.mois(-1), 80000, 6000);
select public.enregistrer_paiement(t.id('b1'), 86000, t.mois(-1) + 3, 'virement', 'locataire', null);
select public.enregistrer_paiement(t.id('b2'), 86000, t.mois(-1) + 3, 'virement', 'locataire', null);
insert into t.ids select 'crg_ancien', public.valider_crg(t.id('m_ancien'), t.mois(-1), t.mois(0) - 1);
insert into t.ids select 'crg_h', public.valider_crg(t.id('m_h'), t.mois(-1), t.mois(0) - 1);
select t.vaut('avant le retour : le mandat hors charges donne 56 € d''honoraires, l''ancien 60,20 €',
  $$select (select honoraires_ht_cents from public.crg where id = t.id('crg_h')) || '/' || (select honoraires_ht_cents from public.crg where id = t.id('crg_ancien'))$$, '5600/6020');

-- Retour arrière (dans l'ordre inverse des migrations) ------------------------------------------------------------------------------
reset role;
\i retour/20261127000074_crg_lot_envois.sql
\i retour/20261127000073_crg_base_honoraires_depot.sql

select t.vaut('retour : les colonnes ajoutées ont disparu',
  $$select count(*) from information_schema.columns where table_schema = 'public' and table_name in ('mandats', 'crg') and column_name in ('base_honoraires', 'depot_garantie_detenteur')$$, '0');
select t.vaut('retour : les fonctions et la table du lot D ont disparu',
  $$select (to_regprocedure('public.generer_crg_lot(uuid,date,date,boolean)') is null) || '/' || (to_regprocedure('public.apercu_crg_lot(uuid,date,date)') is null)
         || '/' || (to_regprocedure('public.creer_mandat_avec_options(uuid,date,numeric,numeric,text,text)') is null) || '/' || (to_regprocedure('private.imputation_paiements(uuid)') is null)
         || '/' || (to_regclass('public.crg_envois') is null) || '/' || (to_regclass('public.crg_envoi_etat') is null)$$, 'true/true/true/true/true/true');
select t.connecter(t.id('chloe'));
select t.vaut('retour : les CRG émis gardent leurs montants et restent consultables', $$select honoraires_ht_cents || '/' || net_cents from public.crg where id = t.id('crg_h')$$, '5600/79280');
select t.vaut('retour : le calcul d''avant est rétabli (charges comprises pour tous : 7 % de 860 €)',
  $$select (s ->> 'honoraires_ht_cents') || '/' || (s ->> 'assiette_cents') || '/' || (s ->> 'depots_garantie_cents') from public.simuler_crg(t.id('m_h'), t.mois(0), current_date) s$$, '0/0/0');
select t.vaut('retour : les écritures sont intactes', $$select sum(solde_cents) from public.soldes_comptes$$, '0');
select t.vaut('retour : un nouveau mandat se crée comme avant', $$select public.creer_mandat(t.id('prop'), current_date, 5, 20) is not null$$, 'true');
select t.vaut('retour : l''espace du propriétaire est rétabli dans sa version d''origine (fonction toujours présente)', $$select to_regprocedure('public.espace_proprietaire(text)') is not null$$, 'true');

-- Migrations rejouées -----------------------------------------------------------------------------------------------------------------
reset role;
\i migrations/20261127000073_crg_base_honoraires_depot.sql
\i migrations/20261127000074_crg_lot_envois.sql
select t.connecter(t.id('chloe'));
select t.vaut('migration rejouée : tous les mandats existants sont en « charges comprises » (comportement d''avant)',
  $$select string_agg(distinct base_honoraires, ',') from public.mandats$$, 'charges_comprises');
insert into t.ids select 'm_neuf', public.creer_mandat_avec_options(t.id('prop'), current_date, 7, 20, 'hors_charges', 'proprietaire');
select t.vaut('migration rejouée : le choix explicite fonctionne de nouveau',
  $$select base_honoraires || '/' || depot_garantie_detenteur from public.mandats where id = t.id('m_neuf')$$, 'hors_charges/proprietaire');
select t.vaut('migration rejouée : l''ancien CRG garde ses montants',
  $$select honoraires_ht_cents || '/' || base_honoraires from public.crg where id = t.id('crg_ancien')$$, '6020/charges_comprises');
select t.vaut('migration rejouée : la simulation donne le nouveau détail',
  $$select (s ? 'depots_garantie') || '/' || (s ? 'loyer_encaisse_cents') from public.simuler_crg(t.id('m_h'), t.mois(0), current_date) s$$, 'true/true');
select t.vaut('migration rejouée : la génération en lot et le suivi des envois sont de retour',
  $$select jsonb_array_length(public.apercu_crg_lot(t.id('org_chloe'), t.mois(-1), t.mois(0) - 1) -> 'mandats') || '/' || (select count(*) from public.crg_envoi_etat)$$, '2/2');
