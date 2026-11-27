-- Édition Pro — propriétaires, mandats, honoraires, comptes rendus de gestion (CRG).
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
insert into public.organisation_membres (organisation_id, user_id, role) values
  (t.id('org_chloe'), t.id('denis'), 'lecteur'), (t.id('org_chloe'), t.id('emma'), 'mandant');

-- Réservé à l'offre Pro ------------------------------------------------------------
select t.connecter(t.id('alice'));
select t.refuse('un particulier ne crée pas de propriétaire mandant',
  $$select public.creer_proprietaire(t.id('org_alice'), '{"nom":"Dupont"}')$$, 'GF004');

-- Propriétaire, mandat, logements ---------------------------------------------------
select t.connecter(t.id('chloe'));
insert into t.ids select 'prop', public.creer_proprietaire(t.id('org_chloe'), '{"civilite":"M.","prenom":"Paul","nom":"Dupont","email":"paul@exemple.test"}');
insert into t.ids select 'mandat', public.creer_mandat(t.id('prop'), current_date - 400, 7.00, 20.00);
select t.vaut('le mandat prend le numéro 1 du registre', $$select numero from public.mandats where id = t.id('mandat')$$, '1');
insert into t.ids select 'mandat2', public.creer_mandat(t.id('prop'), current_date - 100, 5.50, 20.00);
select t.vaut('le suivant prend le numéro 2', $$select numero from public.mandats where id = t.id('mandat2')$$, '2');
select t.refuse('taux d''honoraires hors bornes', $$select public.creer_mandat(t.id('prop'), current_date, 120, 20)$$, 'GF040');
select t.refuse('le numéro de registre ne se modifie pas', $$update public.mandats set numero = 99 where id = t.id('mandat')$$);

with l as (insert into public.lots (organisation_id, designation) values (t.id('org_chloe'), 'Lot 1'), (t.id('org_chloe'), 'Lot 2'), (t.id('org_chloe'), 'Lot hors mandat') returning id, designation)
insert into t.ids select case designation when 'Lot 1' then 'lot_1' when 'Lot 2' then 'lot_2' else 'lot_3' end, id from l;
select t.lignes('rattachement de deux logements au mandat', $$select public.rattacher_lot(t.id('lot_1'), t.id('mandat')), public.rattacher_lot(t.id('lot_2'), t.id('mandat'))$$, 1);

-- Honoraires : 7 % HT sur 650 € encaissés dont 500 € de dépôt de garantie (cas du cahier des charges) ----
insert into t.ids select 'bail_1', t.loc('lot_1', t.mois(-1), 50000, 0);
select public.enregistrer_depot_garantie(t.id('bail_1'), 50000, t.mois(-1), 'virement');
select public.enregistrer_paiement(t.id('bail_1'), 15000, t.mois(-1), 'virement', 'locataire', null);
select t.vaut('le dépôt de garantie ne solde aucun loyer',
  $$select statut || '/' || paye_cents from public.echeances_etat where bail_id = t.id('bail_1') order by periode_debut limit 1$$, 'partiel/15000');
select t.vaut('650 € encaissés dont 500 € de dépôt : assiette 150 €, honoraires 10,50 € HT',
  $$select (s ->> 'encaisse_cents') || '/' || (s ->> 'depots_garantie_cents') || '/' || (s ->> 'assiette_cents') || '/' || (s ->> 'honoraires_ht_cents') || '/' || (s ->> 'tva_cents')
      from public.simuler_crg(t.id('mandat'), t.mois(-1), (t.mois(0) - 1)) s$$, '15000/50000/15000/1050/210');

-- Un mois complet : deux logements, une dépense payée pour le propriétaire ---------------
insert into t.ids select 'bail_2', t.loc('lot_2', t.mois(-1), 80000, 6000);
select public.enregistrer_paiement(t.id('bail_2'), 86000, t.mois(-1) + 3, 'virement', 'locataire', null);
select public.enregistrer_paiement(t.id('bail_1'), 35000, t.mois(-1) + 5, 'cheque', 'locataire', null);
insert into t.ids select 'dep', public.enregistrer_depense(t.id('org_chloe'), t.id('lot_2'), t.mois(-1) + 10, 'Remplacement du chauffe-eau', 'Plombier', 42000, 'travaux');
-- Hors mandat : n'entre pas dans le CRG.
insert into t.ids select 'bail_3', t.loc('lot_3', t.mois(-1), 30000, 0);
select public.enregistrer_paiement(t.id('bail_3'), 30000, t.mois(-1) + 2, 'virement', 'locataire', null);

select t.vaut('simulation du mois : encaissé 1 360 €, honoraires 95,20 € HT + 19,04 € de TVA, dépenses 420 €, net 825,76 €',
  $$select (s ->> 'encaisse_cents') || '/' || (s ->> 'honoraires_ht_cents') || '/' || (s ->> 'tva_cents') || '/' || (s ->> 'depenses_cents') || '/' || (s ->> 'net_cents')
      from public.simuler_crg(t.id('mandat'), t.mois(-1), (t.mois(0) - 1)) s$$, '136000/9520/1904/42000/82576');
select t.vaut('simuler n''écrit rien', $$select count(*) from public.crg$$, '0');
insert into t.ids select 'crg1', public.valider_crg(t.id('mandat'), t.mois(-1), (t.mois(0) - 1));
select t.vaut('le CRG validé porte le numéro 1 et le net à reverser',
  $$select numero || '/' || net_cents || '/' || statut from public.crg where id = t.id('crg1')$$, '1/82576/valide');
select t.vaut('il garde le détail des encaissements et des dépenses',
  $$select jsonb_array_length(detail -> 'encaissements') || '/' || jsonb_array_length(detail -> 'depenses') from public.crg where id = t.id('crg1')$$, '3/1');
select t.refuse('un second CRG sur la même période', $$select public.valider_crg(t.id('mandat'), t.mois(-1), (t.mois(0) - 1))$$, 'GF041');
select t.refuse('une période à cheval sur un CRG validé', $$select public.simuler_crg(t.id('mandat'), t.mois(-1) + 10, t.mois(0) + 5)$$, 'GF041');
select t.refuse('un CRG validé ne se modifie pas', $$update public.crg set net_cents = 1 where id = t.id('crg1')$$);

-- Comptabilité mandant ----------------------------------------------------------------------
select t.vaut('les honoraires sont au compte de l''agence', $$select -solde_cents from public.soldes_comptes where numero = '7061'$$, '9520');
select t.vaut('la TVA sur honoraires est collectée', $$select -solde_cents from public.soldes_comptes where numero = '44571'$$, '1904');
select t.vaut('banque des fonds mandants : encaissé + dépôt − dépense − reversement',
  $$select solde_cents from public.soldes_comptes where numero = '5121'$$, (136000 + 50000 - 42000 - 82576)::text);
select t.vaut('le loyer hors mandat reste dans les comptes propres de l''agence',
  $$select solde_cents from public.soldes_comptes where numero = '512'$$, '30000');
select t.vaut('le dépôt de garantie est au compte des dépôts reçus', $$select -solde_cents from public.soldes_comptes where numero = '165'$$, '50000');
select t.vaut('la balance est équilibrée', $$select sum(solde_cents) from public.soldes_comptes$$, '0');
select t.vaut('compte du propriétaire : il lui reste dû ce qui a été appelé et pas encore encaissé',
  $$select (select -sum(solde_cents) from public.soldes_tiers where tiers_type = 'proprietaire' and tiers_id = t.id('mandat'))
         = (select sum(solde_cents) from public.baux_soldes where bail_id in (t.id('bail_1'), t.id('bail_2')))$$, 'true');

-- Mandat débiteur : rien à reverser, le solde est reporté -----------------------------------------
insert into t.ids select 'dep2', public.enregistrer_depense(t.id('org_chloe'), t.id('lot_1'), current_date, 'Réfection de la toiture', 'Couvreur', 900000, 'travaux');
select t.vaut('dépenses supérieures aux encaissements : net négatif, reversement nul',
  $$select ((s ->> 'net_cents')::int < 0) || '/' || (s ->> 'reversement_cents') from public.simuler_crg(t.id('mandat'), t.mois(0), current_date) s$$, 'true/0');

-- Annulation -----------------------------------------------------------------------------------------
select t.lignes('annulation du CRG', $$select public.annuler_crg(t.id('crg1'))$$, 1);
select t.vaut('les honoraires et le reversement sont contrepassés',
  $$select (select solde_cents from public.soldes_comptes where numero = '7061') || '/' || (select statut from public.crg where id = t.id('crg1'))$$, '0/annule');
select t.refuse('annuler deux fois', $$select public.annuler_crg(t.id('crg1'))$$, 'GF041');
select t.lignes('la période redevient disponible', $$select public.valider_crg(t.id('mandat'), t.mois(-1), (t.mois(0) - 1))$$, 1);
select t.vaut('le nouveau CRG prend le numéro suivant, sans réutiliser l''ancien', $$select max(numero) from public.crg$$, '2');

-- Cloisonnement et rôles --------------------------------------------------------------------------------
select t.connecter(t.id('alice'));
select t.vaut('un autre compte ne voit ni propriétaires, ni mandats, ni CRG',
  $$select (select count(*) from public.proprietaires) + (select count(*) from public.mandats) + (select count(*) from public.crg)$$, '0');
select t.refuse('ni ne valide un CRG de l''agence', $$select public.valider_crg(t.id('mandat'), t.mois(0), current_date)$$, '42501');
select t.refuse('ni ne le simule', $$select public.simuler_crg(t.id('mandat'), t.mois(0), current_date)$$, '42501');
select t.connecter(t.id('denis'));
select t.vaut('le lecteur de l''agence consulte les CRG', $$select count(*) from public.crg$$, '2');
select t.refuse('mais n''en valide pas', $$select public.valider_crg(t.id('mandat'), t.mois(0), current_date)$$, '42501');
select t.connecter(t.id('emma'));
select t.vaut('un propriétaire client (espace en ligne à venir) ne lit pas les tables de gestion',
  $$select (select count(*) from public.crg) + (select count(*) from public.mandats)$$, '0');
