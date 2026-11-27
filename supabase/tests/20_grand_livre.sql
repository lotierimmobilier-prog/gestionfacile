-- Lot 2 — grand livre : plan de comptes, journaux, écritures équilibrées, périodes,
-- contrepassation, lettrage, soldes.
create function t.compte(p_numero text) returns uuid language sql stable as $$
  select id from public.comptes where numero = p_numero and organisation_id = t.id('org_alice') $$;
create function t.journal(p_code text) returns uuid language sql stable as $$
  select id from public.journaux where code = p_code and organisation_id = t.id('org_alice') $$;
grant execute on all functions in schema t to authenticated;
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.connecter(t.id('chloe'));
insert into t.ids select 'org_chloe', public.creer_organisation('Agence Chloé', 'agence');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values
  (t.id('org_alice'), t.id('denis'), 'lecteur'), (t.id('org_alice'), t.id('emma'), 'locataire');

-- Mise en place automatique ----------------------------------------------------
select t.connecter(t.id('alice'));
select t.vaut('le plan de comptes est créé avec le compte',
  $$select count(*) from public.comptes where numero in ('411', '512', '706', '165')$$, '4');
select t.vaut('les journaux aussi', $$select string_agg(code, ',' order by code) from public.journaux$$, 'AC,AN,BQ,OD,VT');
select t.vaut('l''exercice en cours est ouvert',
  $$select statut from public.periodes where current_date between debut and fin$$, 'ouverte');
select t.vaut('pas de compte de fonds mandants chez un particulier', $$select count(*) from public.comptes where numero = '404'$$, '0');
select t.connecter(t.id('chloe'));
select t.vaut('une agence a ses comptes de gérance',
  $$select count(*) from public.comptes where numero in ('404', '5121', '7061')$$, '3');

-- Écriture équilibrée -----------------------------------------------------------
select t.connecter(t.id('alice'));
insert into t.ids values ('locataire_x', gen_random_uuid());

-- Avis d'échéance de 650 € : 600 € de loyer + 50 € de provisions.
insert into t.ids select 'e1', public.creer_ecriture(t.id('org_alice'), 'VT', current_date, 'Avis d''échéance', jsonb_build_array(
  jsonb_build_object('compte', '411', 'debit', 65000, 'tiers_type', 'locataire', 'tiers_id', t.id('locataire_x')),
  jsonb_build_object('compte', '706', 'credit', 60000),
  jsonb_build_object('compte', '708', 'credit', 5000)));
select t.vaut('l''écriture naît en brouillon', $$select statut from public.ecritures where id = t.id('e1')$$, 'brouillon');
select t.vaut('un brouillon ne compte pas dans les soldes', $$select count(*) from public.soldes_comptes where solde_cents <> 0$$, '0');
select t.lignes('validation', $$select public.valider_ecriture(t.id('e1'))$$, 1);
select t.vaut('elle reçoit le numéro 1', $$select numero from public.ecritures where id = t.id('e1')$$, '1');
select t.vaut('solde du compte locataires', $$select solde_cents from public.soldes_comptes where numero = '411'$$, '65000');
select t.vaut('solde du compte loyers', $$select solde_cents from public.soldes_comptes where numero = '706'$$, '-60000');
select t.vaut('la balance est équilibrée', $$select sum(solde_cents) from public.soldes_comptes$$, '0');

-- Encaissement partiel de 300 €.
insert into t.ids select 'e2', public.creer_ecriture(t.id('org_alice'), 'BQ', current_date, 'Virement reçu', jsonb_build_array(
  jsonb_build_object('compte', '512', 'debit', 30000),
  jsonb_build_object('compte', '411', 'credit', 30000, 'tiers_type', 'locataire', 'tiers_id', t.id('locataire_x'))));
select public.valider_ecriture(t.id('e2'));
select t.vaut('solde du locataire après paiement partiel : 350 € dus',
  $$select solde_cents from public.soldes_tiers where tiers_id = t.id('locataire_x')$$, '35000');

-- Refus ---------------------------------------------------------------------------
select t.refuse('écriture déséquilibrée', $$select public.valider_ecriture(public.creer_ecriture(t.id('org_alice'), 'OD', current_date, 'Bancale', jsonb_build_array(
  jsonb_build_object('compte', '512', 'debit', 10000), jsonb_build_object('compte', '706', 'credit', 9999))))$$, 'GF010');
select t.refuse('écriture à une seule ligne', $$select public.valider_ecriture(public.creer_ecriture(t.id('org_alice'), 'OD', current_date, 'Seule', jsonb_build_array(
  jsonb_build_object('compte', '512', 'debit', 0))))$$);
select t.refuse('ligne à la fois au débit et au crédit', $$select public.creer_ecriture(t.id('org_alice'), 'OD', current_date, 'Double', jsonb_build_array(
  jsonb_build_object('compte', '512', 'debit', 100, 'credit', 100), jsonb_build_object('compte', '706', 'credit', 0)))$$);
select t.refuse('montant négatif', $$select public.creer_ecriture(t.id('org_alice'), 'OD', current_date, 'Négatif', jsonb_build_array(
  jsonb_build_object('compte', '512', 'debit', -100), jsonb_build_object('compte', '706', 'credit', -100)))$$);
select t.refuse('compte inconnu', $$select public.creer_ecriture(t.id('org_alice'), 'OD', current_date, 'Inconnu', jsonb_build_array(
  jsonb_build_object('compte', '999', 'debit', 100), jsonb_build_object('compte', '706', 'credit', 100)))$$);
select t.lignes('brouillon vide créé directement dans la table',
  $$insert into public.ecritures (organisation_id, journal_id, date_ecriture, libelle) values (t.id('org_alice'), t.journal('OD'), current_date, 'Direct')$$, 1);
select t.refuse('le valider directement, sans passer par la fonction, est contrôlé aussi',
  $$update public.ecritures set statut = 'validee' where libelle = 'Direct'$$, 'GF010');
select t.lignes('une écriture ne naît jamais validée',
  $$insert into public.ecritures (organisation_id, journal_id, date_ecriture, libelle, statut, numero) values (t.id('org_alice'), t.journal('OD'), current_date, 'Forcée', 'validee', 99)$$, 1);
select t.vaut('elle est ramenée en brouillon', $$select statut || '/' || coalesce(numero::text, 'sans numéro') from public.ecritures where libelle = 'Forcée'$$, 'brouillon/sans numéro');

-- Une écriture validée ne se modifie plus -----------------------------------------
select t.refuse('modifier le libellé d''une écriture validée',
  $$update public.ecritures set libelle = 'Autre' where id = t.id('e1')$$, 'GF011');
select t.refuse('modifier un montant', $$update public.ecriture_lignes set debit_cents = 1 where ecriture_id = t.id('e1') and debit_cents > 0$$, 'GF011');
select t.refuse('ajouter une ligne', $$insert into public.ecriture_lignes (ecriture_id, organisation_id, compte_id, debit_cents) values (t.id('e1'), t.id('org_alice'), t.compte('512'), 100)$$, 'GF011');
select t.refuse('supprimer une ligne', $$delete from public.ecriture_lignes where ecriture_id = t.id('e1')$$, 'GF011');
select t.refuse('supprimer l''écriture', $$delete from public.ecritures where id = t.id('e1')$$, 'GF011');
select t.refuse('la repasser en brouillon', $$update public.ecritures set statut = 'brouillon' where id = t.id('e1')$$, 'GF011');

-- Lettrage --------------------------------------------------------------------------
select t.refuse('lettrage déséquilibré (650 € contre 300 €)',
  $$select public.lettrer(array(select id from public.ecriture_lignes where tiers_id = t.id('locataire_x')))$$, 'GF012');
insert into t.ids select 'e3', public.creer_ecriture(t.id('org_alice'), 'BQ', current_date, 'Solde reçu', jsonb_build_array(
  jsonb_build_object('compte', '512', 'debit', 35000),
  jsonb_build_object('compte', '411', 'credit', 35000, 'tiers_type', 'locataire', 'tiers_id', t.id('locataire_x'))));
select public.valider_ecriture(t.id('e3'));
select t.lignes('lettrage de l''avis avec ses deux règlements',
  $$select public.lettrer(array(select id from public.ecriture_lignes where tiers_id = t.id('locataire_x')))$$, 1);
select t.vaut('les trois lignes portent la même lettre',
  $$select count(distinct lettrage) || '/' || count(*) from public.ecriture_lignes where tiers_id = t.id('locataire_x') and lettrage is not null$$, '1/3');
select t.refuse('lettrer deux fois', $$select public.lettrer(array(select id from public.ecriture_lignes where tiers_id = t.id('locataire_x')))$$, 'GF012');

-- Contrepassation ------------------------------------------------------------------
insert into t.ids select 'e4', public.creer_ecriture(t.id('org_alice'), 'BQ', current_date, 'Chèque encaissé', jsonb_build_array(
  jsonb_build_object('compte', '512', 'debit', 20000), jsonb_build_object('compte', '706', 'credit', 20000)));
select public.valider_ecriture(t.id('e4'));
insert into t.ids select 'e4c', public.contrepasser(t.id('e4'), current_date, 'Chèque impayé');
select t.vaut('la contrepassation est validée et liée à l''origine',
  $$select statut || '/' || (contrepasse_de = t.id('e4')) from public.ecritures where id = t.id('e4c')$$, 'validee/true');
select t.vaut('banque : 300 + 350 + 200 − 200', $$select solde_cents from public.soldes_comptes where numero = '512'$$, '65000');
select t.refuse('contrepasser deux fois la même écriture', $$select public.contrepasser(t.id('e4'), current_date, 'Encore')$$, 'GF013');
select t.refuse('contrepasser un brouillon', $$select public.contrepasser(public.creer_ecriture(t.id('org_alice'), 'OD', current_date, 'Brouillon', jsonb_build_array(
  jsonb_build_object('compte', '512', 'debit', 100), jsonb_build_object('compte', '706', 'credit', 100))), current_date, 'Non')$$, 'GF013');
select t.vaut('la balance reste équilibrée', $$select sum(solde_cents) from public.soldes_comptes$$, '0');
select t.vaut('les numéros se suivent sans trou', $$select string_agg(numero::text, ',' order by numero) from public.ecritures where numero is not null$$, '1,2,3,4,5');

-- Périodes ---------------------------------------------------------------------------
insert into t.ids select 'p', id from public.periodes where current_date between debut and fin;
select t.refuse('clôturer une période qui contient un brouillon', $$select public.cloturer_periode(t.id('p'))$$, 'GF014');
delete from public.ecritures where statut = 'brouillon';
select t.lignes('clôture de la période', $$select public.cloturer_periode(t.id('p'))$$, 1);
select t.refuse('créer une écriture dans une période clôturée', $$select public.creer_ecriture(t.id('org_alice'), 'OD', current_date, 'Trop tard', jsonb_build_array(
  jsonb_build_object('compte', '512', 'debit', 100), jsonb_build_object('compte', '706', 'credit', 100)))$$, 'GF014');
select t.refuse('contrepasser à une date clôturée', $$select public.contrepasser(t.id('e1'), current_date, 'Trop tard')$$, 'GF014');
select t.refuse('rouvrir la période depuis le navigateur', $$update public.periodes set statut = 'ouverte' where id = t.id('p')$$);
select t.refuse('deux périodes qui se chevauchent',
  $$insert into public.periodes (organisation_id, debut, fin) values (t.id('org_alice'), current_date, current_date + 10)$$, 'GF014');
select t.lignes('contrepasser sur l''exercice suivant reste possible',
  $$with p as (insert into public.periodes (organisation_id, debut, fin)
      select t.id('org_alice'), fin + 1, fin + 365 from public.periodes where id = t.id('p') returning debut)
    select public.contrepasser(t.id('e2'), (select debut from p), 'Rejet constaté après clôture')$$, 1);

-- Cloisonnement et rôles ----------------------------------------------------------------
select t.connecter(t.id('bruno'));
select t.vaut('Bruno ne voit aucune écriture d''Alice', $$select count(*) from public.ecritures where organisation_id = t.id('org_alice')$$, '0');
select t.vaut('ni ses lignes', $$select count(*) from public.ecriture_lignes where organisation_id = t.id('org_alice')$$, '0');
select t.vaut('ni ses soldes', $$select count(*) from public.soldes_comptes where organisation_id = t.id('org_alice')$$, '0');
select t.vaut('ni ses soldes de tiers', $$select count(*) from public.soldes_tiers where organisation_id = t.id('org_alice')$$, '0');
select t.refuse('Bruno ne peut pas écrire dans les comptes d''Alice', $$select public.creer_ecriture(t.id('org_alice'), 'OD', current_date + 400, 'Intrus', jsonb_build_array(
  jsonb_build_object('compte', '512', 'debit', 100), jsonb_build_object('compte', '706', 'credit', 100)))$$, '42501');
select t.refuse('ni valider', $$select public.valider_ecriture(t.id('e1'))$$);
select t.refuse('ni contrepasser', $$select public.contrepasser(t.id('e3'), current_date + 400, 'Intrus')$$);
select t.connecter(t.id('denis'));
select t.vaut('le lecteur consulte les soldes', $$select count(*) > 0 from public.soldes_comptes$$, 'true');
select t.refuse('mais ne passe pas d''écriture', $$select public.creer_ecriture(t.id('org_alice'), 'OD', current_date + 400, 'Lecteur', jsonb_build_array(
  jsonb_build_object('compte', '512', 'debit', 100), jsonb_build_object('compte', '706', 'credit', 100)))$$, '42501');
select t.connecter(t.id('emma'));
select t.vaut('un locataire ne voit pas la comptabilité du bailleur', $$select count(*) from public.ecritures$$, '0');
