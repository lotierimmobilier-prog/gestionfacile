-- Lot D (CRG) : base des honoraires (hors charges / charges comprises), période réglée par chaque encaissement, dépôt de garantie.
create function t.loc(p_lot text, p_debut date, p_loyer int, p_charges int) returns uuid language sql as $$
  select public.creer_location(t.id('org_chloe'), t.id(p_lot), jsonb_build_object('nom', 'Locataire ' || p_lot),
    jsonb_build_object('type', 'vide', 'date_debut', p_debut, 'loyer_cents', p_loyer, 'charges_cents', p_charges, 'depot_garantie_cents', p_loyer)) $$;
create function t.mois(p int) returns date language sql stable as $$ select (date_trunc('month', current_date) + make_interval(months => p))::date $$;
grant execute on all functions in schema t to authenticated;

select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('chloe'));
insert into t.ids select 'org_chloe', public.creer_organisation('Agence Chloé', 'agence');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_chloe'), t.id('denis'), 'lecteur');

-- Mandats : défaut conservé pour l'existant, choix explicite pour les nouveaux ----------------------------------
select t.connecter(t.id('chloe'));
insert into t.ids select 'prop', public.creer_proprietaire(t.id('org_chloe'), '{"civilite":"M.","prenom":"Paul","nom":"Dupont","email":"paul@exemple.test"}');
insert into t.ids select 'm_ancien', public.creer_mandat(t.id('prop'), current_date - 400, 7.00, 20.00);
select t.vaut('un mandat créé comme avant garde la base « charges comprises » : aucun montant ne change',
  $$select base_honoraires from public.mandats where id = t.id('m_ancien')$$, 'charges_comprises');
select t.vaut('et son détenteur du dépôt de garantie reste non précisé', $$select coalesce(depot_garantie_detenteur, 'non précisé') from public.mandats where id = t.id('m_ancien')$$, 'non précisé');
insert into t.ids select 'm_c', public.creer_mandat_avec_options(t.id('prop'), current_date - 300, 7.00, 20.00, 'charges_comprises', 'agence');
insert into t.ids select 'm_h', public.creer_mandat_avec_options(t.id('prop'), current_date - 300, 7.00, 20.00, 'hors_charges', 'proprietaire');
select t.vaut('le choix fait à la création est enregistré',
  $$select (select base_honoraires || '/' || depot_garantie_detenteur from public.mandats where id = t.id('m_h')) || ' ' || (select base_honoraires || '/' || depot_garantie_detenteur from public.mandats where id = t.id('m_c'))$$,
  'hors_charges/proprietaire charges_comprises/agence');
insert into t.ids select 'm_defaut', public.creer_mandat_avec_options(t.id('prop'), current_date - 10, 5, 20, null, null);
select t.vaut('sans choix, le défaut est « charges comprises »', $$select base_honoraires from public.mandats where id = t.id('m_defaut')$$, 'charges_comprises');
select t.vaut('les numéros de registre se suivent', $$select string_agg(numero::text, ',' order by numero) from public.mandats$$, '1,2,3,4');
select t.refuse('une base inconnue', $$select public.creer_mandat_avec_options(t.id('prop'), current_date, 7, 20, 'toutes_taxes', null)$$, 'GF360');
select t.refuse('un détenteur inconnu', $$select public.creer_mandat_avec_options(t.id('prop'), current_date, 7, 20, 'hors_charges', 'notaire')$$, 'GF361');
select t.refuse('un taux hors bornes', $$select public.creer_mandat_avec_options(t.id('prop'), current_date, 70, 20, 'hors_charges', null)$$, 'GF040');

-- Logements -------------------------------------------------------------------------------------------------------
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_chloe'), 'Lot C'), (t.id('org_chloe'), 'Lot H'), (t.id('org_chloe'), 'Lot M'), (t.id('org_chloe'), 'Lot A') returning id, designation)
insert into t.ids select 'lot_' || lower(right(designation, 1)), id from l;
select public.rattacher_lot(t.id('lot_c'), t.id('m_c')), public.rattacher_lot(t.id('lot_h'), t.id('m_h')),
       public.rattacher_lot(t.id('lot_m'), t.id('m_h')), public.rattacher_lot(t.id('lot_a'), t.id('m_defaut'));

-- Cas A : mandat « charges comprises », 860 € encaissés d'un coup (800 € de loyer + 60 € de charges) ---------------------
insert into t.ids select 'bail_c', t.loc('lot_c', t.mois(-1), 80000, 6000);
select public.enregistrer_paiement(t.id('bail_c'), 86000, t.mois(-1) + 3, 'virement', 'locataire', null);
select t.vaut('charges comprises : assiette = 860 €, honoraires 7 % = 60,20 € HT, TVA 12,04 €',
  $$select (s ->> 'assiette_cents') || '/' || (s ->> 'honoraires_ht_cents') || '/' || (s ->> 'tva_cents') || '/' || (s ->> 'base_honoraires')
      from public.simuler_crg(t.id('m_c'), t.mois(-1), t.mois(0) - 1) s$$, '86000/6020/1204/charges_comprises');

-- Cas B : mandat « hors charges » : 860 € versés en deux fois sur un loyer de 800 € + 60 € de charges ----------------
insert into t.ids select 'bail_h', t.loc('lot_h', t.mois(-1), 80000, 6000);
select public.enregistrer_paiement(t.id('bail_h'), 20000, t.mois(-1) + 2, 'virement', 'locataire', null);
select public.enregistrer_paiement(t.id('bail_h'), 66000, t.mois(-1) + 4, 'virement', 'locataire', null);
-- Cas C : loyer de 500 € seul, trois mois d'arriérés réglés par deux paiements ------------------------------------------
insert into t.ids select 'bail_m', t.loc('lot_m', t.mois(-3), 50000, 0);
select public.enregistrer_paiement(t.id('bail_m'), 30000, t.mois(-1) + 5, 'virement', 'locataire', null);
select public.enregistrer_paiement(t.id('bail_m'), 90000, t.mois(-1) + 10, 'cheque', 'locataire', null);

select t.vaut('hors charges : les parts de loyer des paiements forment l''assiette (800 € + 1 200 €), les charges (60 €) en sont exclues',
  $$select (s ->> 'encaisse_cents') || '/' || (s ->> 'loyer_encaisse_cents') || '/' || (s ->> 'charges_encaissees_cents') || '/' || (s ->> 'assiette_cents')
      from public.simuler_crg(t.id('m_h'), t.mois(-1), t.mois(0) - 1) s$$, '206000/200000/6000/200000');
select t.vaut('hors charges : honoraires 7 % de 2 000 € = 140 € HT, TVA 28 €, net = encaissé − honoraires − TVA',
  $$select (s ->> 'honoraires_ht_cents') || '/' || (s ->> 'tva_cents') || '/' || (s ->> 'net_cents')
      from public.simuler_crg(t.id('m_h'), t.mois(-1), t.mois(0) - 1) s$$, '14000/2800/189200');
select t.vaut('la répartition loyer/charges d''un paiement partiel se fait au prorata, au centime (200 € → 186,05 € de loyer)',
  $$select (e ->> 'loyer_cents') || '/' || (e ->> 'charges_cents') from public.simuler_crg(t.id('m_h'), t.mois(-1), t.mois(0) - 1) s, jsonb_array_elements(s -> 'encaissements') e
     where e ->> 'lot' = 'Lot H' and (e ->> 'montant_cents')::int = 20000$$, '18605/1395');
select t.vaut('le second paiement solde le loyer : les parts retombent exactement sur 800 € de loyer et 60 € de charges',
  $$select ((e ->> 'loyer_cents')::int + 18605) || '/' || ((e ->> 'charges_cents')::int + 1395) from public.simuler_crg(t.id('m_h'), t.mois(-1), t.mois(0) - 1) s, jsonb_array_elements(s -> 'encaissements') e
     where e ->> 'lot' = 'Lot H' and (e ->> 'montant_cents')::int = 66000$$, '80000/6000');

-- Période réglée par chaque encaissement ------------------------------------------------------------------------------------
select t.vaut('300 € sur trois mois d''arriérés : le premier mois n''est réglé qu''en partie',
  $$select jsonb_array_length(e -> 'imputations') || '/' || (e -> 'imputations' -> 0 ->> 'montant_cents') || '/' || (e -> 'imputations' -> 0 ->> 'solde') || '/' || (e -> 'imputations' -> 0 ->> 'periode_debut')
      from public.simuler_crg(t.id('m_h'), t.mois(-1), t.mois(0) - 1) s, jsonb_array_elements(s -> 'encaissements') e
     where e ->> 'lot' = 'Lot M' and (e ->> 'montant_cents')::int = 30000$$, '1/30000/false/' || (select to_char((date_trunc('month', current_date) - interval '3 months')::date, 'YYYY-MM-DD')));
select t.vaut('le paiement suivant (900 €) règle trois périodes : 200 € pour solder le 1er mois, le 2e en entier, 200 € sur le 3e',
  $$select string_agg((i ->> 'montant_cents') || ':' || (i ->> 'solde'), ' ' order by i ->> 'periode_debut')
      from public.simuler_crg(t.id('m_h'), t.mois(-1), t.mois(0) - 1) s, jsonb_array_elements(s -> 'encaissements') e, jsonb_array_elements(e -> 'imputations') i
     where e ->> 'lot' = 'Lot M' and (e ->> 'montant_cents')::int = 90000$$, '20000:true 50000:true 20000:false');
select t.vaut('un paiement qui règle exactement un mois : une seule période, soldée',
  $$select (jsonb_array_length(e -> 'imputations')) || '/' || (e -> 'imputations' -> 0 ->> 'solde') || '/' || (e ->> 'avance_cents')
      from public.simuler_crg(t.id('m_c'), t.mois(-1), t.mois(0) - 1) s, jsonb_array_elements(s -> 'encaissements') e where e ->> 'lot' = 'Lot C'$$, '1/true/0');
select t.vaut('les parts imputées d''un paiement s''additionnent à son montant, sur tous les encaissements',
  $$select bool_and((select sum((i ->> 'montant_cents')::int) from jsonb_array_elements(e -> 'imputations') i) + (e ->> 'avance_cents')::int = (e ->> 'montant_cents')::int)
      from public.simuler_crg(t.id('m_h'), t.mois(-1), t.mois(0) - 1) s, jsonb_array_elements(s -> 'encaissements') e$$, 'true');

-- Avance : un paiement qui dépasse tous les loyers appelés ----------------------------------------------------------------------
insert into t.ids select 'bail_a', t.loc('lot_a', t.mois(-1), 10000, 0);
select public.terminer_bail(t.id('bail_a'), t.mois(0) - 1);
select public.enregistrer_paiement(t.id('bail_a'), 25000, t.mois(-1) + 6, 'virement', 'locataire', null);
select t.vaut('250 € pour un seul loyer de 100 € appelé : une période soldée et 150 € d''avance',
  $$select (e -> 'imputations' -> 0 ->> 'montant_cents') || '/' || (e ->> 'avance_cents') || '/' || (e ->> 'loyer_cents')
      from public.simuler_crg(t.id('m_defaut'), t.mois(-1), t.mois(0) - 1) s, jsonb_array_elements(s -> 'encaissements') e$$, '10000/15000/25000');

-- Dépôt de garantie : reçu, conservé par, jamais dans l'assiette ni les encaissements ---------------------------------------
select public.enregistrer_depot_garantie(t.id('bail_h'), 80000, t.mois(-1), 'virement');
select public.enregistrer_depot_garantie(t.id('bail_c'), 30000, t.mois(-1), 'virement');
select t.vaut('le dépôt de garantie (800 €) est listé à part, avec son détenteur',
  $$select (s ->> 'depots_garantie_cents') || '/' || jsonb_array_length(s -> 'depots_garantie') || '/' || (s ->> 'depot_garantie_detenteur')
      from public.simuler_crg(t.id('m_h'), t.mois(-1), t.mois(0) - 1) s$$, '80000/1/proprietaire');
select t.vaut('il n''entre ni dans l''encaissé, ni dans l''assiette, ni dans les honoraires (inchangés)',
  $$select (s ->> 'encaisse_cents') || '/' || (s ->> 'assiette_cents') || '/' || (s ->> 'honoraires_ht_cents') from public.simuler_crg(t.id('m_h'), t.mois(-1), t.mois(0) - 1) s$$, '206000/200000/14000');
select t.vaut('mandat « charges comprises » : le dépôt de 300 € est conservé par l''agence et ne gonfle pas non plus les honoraires',
  $$select (s ->> 'depots_garantie_cents') || '/' || (s ->> 'depot_garantie_detenteur') || '/' || (s ->> 'assiette_cents') || '/' || (s ->> 'honoraires_ht_cents')
      from public.simuler_crg(t.id('m_c'), t.mois(-1), t.mois(0) - 1) s$$, '30000/agence/86000/6020');

-- Validation : un CRG émis fige base, détenteur et détail ------------------------------------------------------------------------
insert into t.ids select 'crg_h', public.valider_crg(t.id('m_h'), t.mois(-1), t.mois(0) - 1);
select t.vaut('le CRG émis porte la base, le détenteur et ses montants',
  $$select base_honoraires || '/' || depot_garantie_detenteur || '/' || assiette_cents || '/' || honoraires_ht_cents || '/' || depots_garantie_cents || '/' || encaisse_cents from public.crg where id = t.id('crg_h')$$,
  'hors_charges/proprietaire/200000/14000/80000/206000');
select t.vaut('le détail garde les périodes réglées et les dépôts reçus',
  $$select jsonb_array_length(detail -> 'depots_garantie') || '/' || (detail ->> 'base_honoraires') || '/' || jsonb_array_length(detail -> 'encaissements' -> 3 -> 'imputations') from public.crg where id = t.id('crg_h')$$, '1/hors_charges/3');
select t.vaut('les honoraires comptabilisés suivent la base : 140 € au compte 7061', $$select -solde_cents from public.soldes_comptes where numero = '7061'$$, '14000');
select t.vaut('la balance reste équilibrée', $$select sum(solde_cents) from public.soldes_comptes$$, '0');
select t.vaut('le dépôt de garantie reste au compte 165, hors honoraires', $$select -solde_cents from public.soldes_comptes where numero = '165'$$, '110000');

-- Modification du mandat : vaut pour la suite, jamais pour un CRG déjà émis ---------------------------------------------------------
select t.lignes('passage du mandat au calcul « charges comprises », dépôts détenus par l''agence', $$select public.modifier_options_mandat(t.id('m_h'), 'charges_comprises', 'agence')$$, 1);
select t.vaut('le CRG déjà émis ne bouge pas (base, détenteur, honoraires)',
  $$select base_honoraires || '/' || depot_garantie_detenteur || '/' || honoraires_ht_cents from public.crg where id = t.id('crg_h')$$, 'hors_charges/proprietaire/14000');
select t.vaut('le mandat porte les nouvelles valeurs',
  $$select base_honoraires || '/' || depot_garantie_detenteur from public.mandats where id = t.id('m_h')$$, 'charges_comprises/agence');
select t.vaut('un nouveau paiement est calculé sur la nouvelle base (charges comprises)',
  $$select (s ->> 'base_honoraires') || '/' || (s ->> 'assiette_cents') from public.simuler_crg(t.id('m_h'), t.mois(0), current_date) s$$, 'charges_comprises/0');
select t.lignes('on ne change que ce qu''on précise : base inchangée, détenteur vidé', $$select public.modifier_options_mandat(t.id('m_h'), null, '')$$, 1);
select t.vaut('détenteur « non précisé », base conservée',
  $$select base_honoraires || '/' || coalesce(depot_garantie_detenteur, 'non précisé') from public.mandats where id = t.id('m_h')$$, 'charges_comprises/non précisé');
select t.refuse('base inconnue à la modification', $$select public.modifier_options_mandat(t.id('m_h'), 'tout_compris', null)$$, 'GF360');
select t.refuse('détenteur inconnu à la modification', $$select public.modifier_options_mandat(t.id('m_h'), null, 'syndic')$$, 'GF361');
select t.refuse('un CRG émis ne se modifie pas : sa base non plus', $$update public.crg set base_honoraires = 'charges_comprises' where id = t.id('crg_h')$$);
select t.refuse('ni son détail', $$update public.crg set detail = '{}'::jsonb where id = t.id('crg_h')$$);
select t.refuse('un mandat ne se modifie pas par les tables : seulement par la fonction', $$update public.mandats set base_honoraires = 'hors_charges' where id = t.id('m_h')$$);
select t.vaut('le journal du compte garde la trace du changement de base',
  $$select count(*) from public.journal_audit where entite = 'mandats' and action = 'modification' and user_id = t.id('chloe')
       and details -> 'avant' ->> 'base_honoraires' = 'hors_charges' and details -> 'apres' ->> 'base_honoraires' = 'charges_comprises'$$, '1');

-- Un CRG « charges comprises » d'un autre mandat n'est pas touché par ce changement ------------------------------------------------
insert into t.ids select 'crg_c', public.valider_crg(t.id('m_c'), t.mois(-1), t.mois(0) - 1);
select t.vaut('mandat « charges comprises » : CRG sur 860 €, honoraires 60,20 €, inchangé par rapport au calcul d''avant',
  $$select base_honoraires || '/' || assiette_cents || '/' || honoraires_ht_cents || '/' || tva_cents || '/' || net_cents from public.crg where id = t.id('crg_c')$$, 'charges_comprises/86000/6020/1204/78776');

-- Cloisonnement et rôles ----------------------------------------------------------------------------------------------------------------
select t.connecter(t.id('alice'));
select t.refuse('un autre compte ne crée pas de mandat chez l''agence', $$select public.creer_mandat_avec_options(t.id('prop'), current_date, 7, 20, 'hors_charges', null)$$, '42501');
select t.refuse('ni ne modifie la base d''un mandat', $$select public.modifier_options_mandat(t.id('m_c'), 'hors_charges', null)$$, '42501');
select t.vaut('ni ne voit ses CRG', $$select count(*) from public.crg$$, '0');
select t.refuse('la fonction d''imputation interne n''est pas ouverte aux comptes', $$select * from private.imputation_paiements(t.id('bail_h'))$$);
select t.connecter(t.id('denis'));
select t.refuse('le lecteur ne modifie pas la base des honoraires', $$select public.modifier_options_mandat(t.id('m_c'), 'hors_charges', null)$$, '42501');
select t.vaut('mais il voit la base et le détenteur de chaque CRG', $$select count(*) from public.crg where base_honoraires is not null$$, '2');
