-- Lots 3 et 4 — locations (locataires, baux), échéances, paiements, quittances.
create function t.bail(p_lot text, p_type text, p_debut date, p_loyer int, p_charges int, p_depot int) returns uuid language sql as $$
  select public.creer_location(t.id('org_alice'), t.id(p_lot),
    jsonb_build_object('prenom', 'Léa', 'nom', 'Martin', 'email', 'lea@exemple.test'),
    jsonb_build_object('type', p_type, 'date_debut', p_debut, 'loyer_cents', p_loyer, 'charges_cents', p_charges, 'depot_garantie_cents', p_depot)) $$;
create function t.etat(p_bail text, p_rang int) returns text language sql stable as $$
  select statut || '/' || paye_cents from public.echeances_etat where bail_id = t.id(p_bail) order by periode_debut offset p_rang - 1 limit 1 $$;
create table t.memo (cle text primary key, n bigint);
grant all on t.memo to authenticated;
grant execute on all functions in schema t to authenticated;

select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
insert into public.organisation_membres (organisation_id, user_id, role) values
  (t.id('org_alice'), t.id('denis'), 'lecteur'), (t.id('org_alice'), t.id('emma'), 'locataire');

select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation, adresse) values
  (t.id('org_alice'), 'T2 Lilas', '12 rue des Lilas'), (t.id('org_alice'), 'Studio', '4 place du Marché'),
  (t.id('org_alice'), 'Boutique', '1 rue du Commerce'), (t.id('org_alice'), 'Pied-à-terre', '9 quai Sud') returning id, designation)
insert into t.ids select case designation when 'T2 Lilas' then 'lot_a' when 'Studio' then 'lot_b' when 'Boutique' then 'lot_c' else 'lot_d' end, id from l;

-- Dépôt de garantie : plafonds (cas du cahier des charges) -------------------------
select t.refuse('dépôt de 1 200 € pour 600 € hors charges en location vide',
  $$select t.bail('lot_a', 'vide', current_date, 60000, 5000, 120000)$$, 'GF020');
select t.refuse('dépôt de plus de 2 mois en meublé', $$select t.bail('lot_b', 'meuble', current_date, 50000, 0, 100001)$$, 'GF020');
select t.refuse('dépôt avec un bail mobilité', $$select t.bail('lot_b', 'mobilite', current_date, 50000, 0, 1)$$, 'GF020');
select t.refuse('date de début absente', $$select t.bail('lot_b', 'vide', null, 50000, 0, 0)$$);
select t.refuse('loyer négatif', $$select t.bail('lot_b', 'vide', current_date, -1, 0, 0)$$);
insert into t.ids select 'bail_c', t.bail('lot_c', 'commercial', current_date, 90000, 0, 270000);
select t.vaut('bail commercial : dépôt librement convenu', $$select depot_garantie_cents from public.baux where id = t.id('bail_c')$$, '270000');
insert into t.ids select 'bail_b', t.bail('lot_b', 'meuble', current_date, 50000, 0, 100000);
select t.vaut('2 mois exactement en meublé : accepté', $$select statut from public.baux where id = t.id('bail_b')$$, 'actif');

-- Entrée le 15 mars : prorata 17/31 (cas du cahier des charges) -----------------------
insert into t.ids select 'bail_a', t.bail('lot_a', 'vide', make_date(extract(year from current_date)::int - 1, 3, 15), 60000, 5000, 60000);
select t.vaut('première échéance au prorata : loyer 329,03 €, charges 27,42 €',
  $$select loyer_cents || '+' || charges_cents || '=' || total_cents from public.echeances where bail_id = t.id('bail_a') order by periode_debut limit 1$$, '32903+2742=35645');
select t.vaut('elle couvre du 15 au 31 mars et se paie à l''entrée',
  $$select to_char(periode_debut, 'DD/MM') || '-' || to_char(periode_fin, 'DD/MM') || ' ' || to_char(date_echeance, 'DD/MM') from public.echeances where bail_id = t.id('bail_a') order by periode_debut limit 1$$, '15/03-31/03 15/03');
select t.vaut('la deuxième est un mois entier, payable le 1er',
  $$select total_cents || ' ' || to_char(date_echeance, 'DD/MM') from public.echeances where bail_id = t.id('bail_a') order by periode_debut offset 1 limit 1$$, '65000 01/04');
select t.vaut('une échéance par mois jusqu''à aujourd''hui, sans trou',
  $$select count(*) = (extract(year from age(date_trunc('month', current_date + 14), date_trunc('month', min(periode_debut)))) * 12
                     + extract(month from age(date_trunc('month', current_date + 14), date_trunc('month', min(periode_debut)))) + 1)
      from public.echeances where bail_id = t.id('bail_a')$$, 'true');
insert into t.memo select 'echeances', count(*) from public.echeances;
select t.lignes('régénération des échéances', $$select public.generer_echeances(t.id('org_alice'))$$, 1);
select t.vaut('régénérer ne crée aucun doublon', $$select count(*) = (select n from t.memo where cle = 'echeances') from public.echeances$$, 'true');
select t.vaut('le logement passe en « loué »', $$select statut from public.lots where id = t.id('lot_a')$$, 'loue');
select t.refuse('un second bail actif sur le même logement', $$select t.bail('lot_a', 'vide', current_date, 60000, 0, 0)$$, 'GF021');

-- Comptabilité : chaque échéance écrit dans le grand livre -------------------------------
select t.vaut('le compte locataires porte tout ce qui a été appelé',
  $$select (select solde_cents from public.soldes_comptes where numero = '411') = (select sum(total_cents) from public.echeances)$$, 'true');
select t.vaut('loyers et charges sont distingués',
  $$select (select -solde_cents from public.soldes_comptes where numero = '708') = (select sum(charges_cents) from public.echeances)$$, 'true');
select t.vaut('la balance est équilibrée', $$select sum(solde_cents) from public.soldes_comptes$$, '0');

-- Paiements : imputation sur la dette la plus ancienne, tolérance d'un euro -------------
select t.vaut('avant tout paiement, la première échéance est en retard', $$select t.etat('bail_a', 1)$$, 'en_retard/0');
insert into t.ids select 'p1', public.enregistrer_paiement(t.id('bail_a'), 35645, current_date, 'virement', 'locataire', null);
select t.vaut('paiement exact : première échéance payée', $$select t.etat('bail_a', 1)$$, 'paye/35645');
select t.vaut('quittance possible', $$select public.quittance_possible((select id from public.echeances where bail_id = t.id('bail_a') order by periode_debut limit 1))$$, 'true');
insert into t.ids select 'p2', public.enregistrer_paiement(t.id('bail_a'), 30000, current_date, 'cheque', 'locataire', 'acompte');
select t.vaut('paiement partiel de 300 € sur 650 €', $$select t.etat('bail_a', 2)$$, 'partiel/30000');
select t.vaut('paiement partiel : reçu, pas de quittance (cas du cahier des charges)',
  $$select public.quittance_possible((select id from public.echeances where bail_id = t.id('bail_a') order by periode_debut offset 1 limit 1))$$, 'false');
select t.vaut('la troisième échéance attend toujours', $$select t.etat('bail_a', 3)$$, 'en_retard/0');
insert into t.ids select 'p3', public.enregistrer_paiement(t.id('bail_a'), 34950, current_date, 'virement', 'caf', null);
select t.vaut('il manque 0,50 € : tolérance d''un euro, échéance payée', $$select t.etat('bail_a', 2)$$, 'paye/64950');
select t.vaut('un versement de la CAF compte comme un autre', $$select payeur from public.paiements where id = t.id('p3')$$, 'caf');
insert into t.ids select 'p4', public.enregistrer_paiement(t.id('bail_a'), 100000, current_date, 'virement', 'locataire', null);
select t.vaut('un gros versement solde la plus ancienne dette d''abord (650 + 0,50 € de reliquat)', $$select t.etat('bail_a', 3)$$, 'paye/65000');
select t.vaut('et entame la suivante avec le reste', $$select t.etat('bail_a', 4)$$, 'partiel/34950');
select t.vaut('la banque a reçu tous les paiements', $$select solde_cents from public.soldes_comptes where numero = '512'$$, '200595');
select t.vaut('solde du bail = appelé − reçu',
  $$select solde_cents = (select sum(total_cents) from public.echeances where bail_id = t.id('bail_a')) - 200595 from public.baux_soldes where bail_id = t.id('bail_a')$$, 'true');
select t.refuse('paiement d''un montant nul', $$select public.enregistrer_paiement(t.id('bail_a'), 0, current_date, 'virement', 'locataire', null)$$, 'GF022');
select t.refuse('paiement daté dans le futur', $$select public.enregistrer_paiement(t.id('bail_a'), 100, current_date + 1, 'virement', 'locataire', null)$$, 'GF022');

-- Annulation d'un paiement (chèque impayé) : contrepassation, jamais de suppression -----
select t.lignes('annulation du gros versement', $$select public.annuler_paiement(t.id('p4'), 'Chèque impayé')$$, 1);
select t.vaut('les échéances retrouvent leur état', $$select t.etat('bail_a', 3)$$, 'en_retard/0');
select t.vaut('le paiement reste visible, marqué annulé', $$select annule_le is not null from public.paiements where id = t.id('p4')$$, 'true');
select t.vaut('la banque est contrepassée', $$select solde_cents from public.soldes_comptes where numero = '512'$$, '100595');
select t.refuse('annuler deux fois', $$select public.annuler_paiement(t.id('p4'), 'Encore')$$, 'GF022');
select t.refuse('supprimer un paiement depuis le navigateur', $$delete from public.paiements where id = t.id('p1')$$);
select t.refuse('modifier un montant depuis le navigateur', $$update public.paiements set montant_cents = 1 where id = t.id('p1')$$);
select t.refuse('créer un bail sans passer par les contrôles', $$insert into public.baux (organisation_id, lot_id, type, date_debut, loyer_cents) values (t.id('org_alice'), t.id('lot_d'), 'vide', current_date, 100)$$);
select t.vaut('la balance reste équilibrée', $$select sum(solde_cents) from public.soldes_comptes$$, '0');

-- Fin de bail ------------------------------------------------------------------------------
insert into t.ids select 'bail_d', t.bail('lot_d', 'vide', (date_trunc('month', current_date) - interval '3 months')::date, 80000, 0, 80000);
select t.vaut('4 échéances générées (les 3 mois passés et le mois en cours, au moins)',
  $$select count(*) >= 4 from public.echeances where bail_id = t.id('bail_d')$$, 'true');
select t.lignes('fin du bail au 10 du mois dernier',
  $$select public.terminer_bail(t.id('bail_d'), (date_trunc('month', current_date) - interval '1 month' + interval '9 days')::date)$$, 1);
select t.vaut('les échéances postérieures disparaissent : il en reste 3', $$select count(*) from public.echeances where bail_id = t.id('bail_d')$$, '3');
select t.vaut('la dernière est ramenée au prorata des 10 jours',
  $$select loyer_cents = round(80000 * 10.0 / extract(day from (date_trunc('month', periode_debut) + interval '1 month - 1 day')))
      from public.echeances where bail_id = t.id('bail_d') order by periode_debut desc limit 1$$, 'true');
select t.vaut('le bail est terminé et le logement redevient vacant',
  $$select b.statut || '/' || l.statut from public.baux b join public.lots l on l.id = b.lot_id where b.id = t.id('bail_d')$$, 'termine/vacant');
select t.vaut('le grand livre suit : 411 = appelé − reçu',
  $$select (select solde_cents from public.soldes_comptes where numero = '411') = (select sum(total_cents) from public.echeances) - 100595$$, 'true');
select t.refuse('supprimer un bail qui a des paiements', $$select public.supprimer_bail(t.id('bail_a'))$$, 'GF021');

-- Données d'exemple : une location complète, sans toucher à la comptabilité ---------------
insert into t.memo select 'ecritures', count(*) from public.ecritures;
select t.lignes('chargement de l''exemple', $$select public.charger_exemple(t.id('org_alice'))$$, 1);
select t.vaut('l''exemple charge une location avec ses loyers et des paiements',
  $$select (select count(*) from public.baux where est_demo) || '/' || ((select count(*) from public.echeances e join public.baux b on b.id = e.bail_id where b.est_demo) > 0)
           || '/' || ((select count(*) from public.paiements p join public.baux b on b.id = p.bail_id where b.est_demo) > 0)$$, '1/true/true');
select t.vaut('sans toucher à la comptabilité', $$select count(*) = (select n from t.memo where cle = 'ecritures') from public.ecritures$$, 'true');
select t.lignes('suppression de l''exemple', $$select public.supprimer_exemple(t.id('org_alice'))$$, 1);
select t.vaut('il ne reste rien de l''exemple',
  $$select (select count(*) from public.baux where est_demo) + (select count(*) from public.locataires where est_demo) + (select count(*) from public.lots where est_demo)$$, '0');
select t.vaut('les vraies locations sont intactes', $$select count(*) from public.baux$$, '4');

-- Cloisonnement et rôles ----------------------------------------------------------------------
select t.connecter(t.id('bruno'));
select t.vaut('Bruno ne voit ni baux, ni locataires, ni échéances, ni paiements d''Alice',
  $$select (select count(*) from public.baux) + (select count(*) from public.locataires) + (select count(*) from public.echeances)
         + (select count(*) from public.paiements) + (select count(*) from public.echeances_etat) + (select count(*) from public.baux_soldes)$$, '0');
select t.refuse('ni n''encaisse sur un bail d''Alice', $$select public.enregistrer_paiement(t.id('bail_a'), 100, current_date, 'virement', 'locataire', null)$$, '42501');
select t.refuse('ni n''annule un de ses paiements', $$select public.annuler_paiement(t.id('p1'), 'Intrus')$$, '42501');
select t.refuse('ni ne loue un de ses logements', $$select public.creer_location(t.id('org_alice'), t.id('lot_d'), '{"nom":"X"}', jsonb_build_object('type', 'vide', 'date_debut', current_date, 'loyer_cents', 100))$$, '42501');
select t.refuse('ni ne place un bail de son compte sur un logement d''Alice',
  $$select public.creer_location(t.id('org_bruno'), t.id('lot_d'), '{"nom":"X"}', jsonb_build_object('type', 'vide', 'date_debut', current_date, 'loyer_cents', 100))$$, 'GF021');
select t.connecter(t.id('denis'));
select t.vaut('le lecteur consulte les loyers', $$select count(*) > 0 from public.echeances_etat$$, 'true');
select t.refuse('mais n''encaisse pas', $$select public.enregistrer_paiement(t.id('bail_a'), 100, current_date, 'virement', 'locataire', null)$$, '42501');
select t.connecter(t.id('emma'));
select t.vaut('un locataire (espace en ligne) ne voit pas la gestion du bailleur',
  $$select (select count(*) from public.baux) + (select count(*) from public.echeances) + (select count(*) from public.paiements)$$, '0');
