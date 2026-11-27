-- Édition Pro — coordonnées bancaires, mandats de prélèvement, ordres SEPA (prélèvements et virements).
create function t.mois(p int) returns date language sql stable as $$ select (date_trunc('month', current_date) + make_interval(months => p))::date $$;
grant execute on all functions in schema t to authenticated;

select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('chloe'));
insert into t.ids select 'org_chloe', public.creer_organisation('Agence Chloé', 'agence');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values
  (t.id('org_chloe'), t.id('denis'), 'gestionnaire'), (t.id('org_chloe'), t.id('emma'), 'lecteur');

select t.connecter(t.id('chloe'));
insert into t.ids select 'prop', public.creer_proprietaire(t.id('org_chloe'), '{"nom":"Dupont"}');
insert into t.ids select 'mandat', public.creer_mandat(t.id('prop'), current_date - 100, 7, 20);
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_chloe'), 'Lot 1'), (t.id('org_chloe'), 'Lot 2'), (t.id('org_chloe'), 'Lot 3') returning id, designation)
insert into t.ids select 'lot_' || right(designation, 1), id from l;
select public.rattacher_lot(t.id('lot_1'), t.id('mandat')), public.rattacher_lot(t.id('lot_2'), t.id('mandat'));
insert into t.ids select 'bail_' || n, public.creer_location(t.id('org_chloe'), t.id('lot_' || n), jsonb_build_object('nom', 'Locataire ' || n),
  jsonb_build_object('type', 'vide', 'date_debut', t.mois(-1), 'loyer_cents', 50000 * n, 'charges_cents', 0)) from generate_series(1, 3) n;

-- Coordonnées bancaires de l'agence : réservées au propriétaire du compte --------------
select t.refuse('ordre de prélèvement sans coordonnées bancaires', $$select public.creer_ordre_prelevements(t.id('org_chloe'), current_date + 5)$$, 'GF050');
select t.lignes('enregistrement du compte et de l''identifiant créancier',
  $$select public.enregistrer_coordonnees_bancaires(t.id('org_chloe'), 'Agence Chloé', 'chiffre-agence', '0189', 'FR12ZZZ123456')$$, 1);
select t.connecter(t.id('denis'));
select t.refuse('un gestionnaire ne change pas le compte bancaire de l''agence',
  $$select public.enregistrer_coordonnees_bancaires(t.id('org_chloe'), 'Pirate', 'x', '0000', 'FR00ZZZ000000')$$, '42501');
select t.vaut('mais il voit que le compte est renseigné, sans l''IBAN chiffré',
  $$select iban_fin from public.coordonnees_bancaires_visibles$$, '0189');
select t.refuse('la table elle-même ne se lit pas', $$select iban_chiffre from public.coordonnees_bancaires$$);

-- Mandats de prélèvement -------------------------------------------------------------------
select t.connecter(t.id('chloe'));
insert into t.ids select 'ms1', public.enregistrer_mandat_sepa(t.id('bail_1'), 'Locataire 1', 'chiffre-1', '3000', current_date - 20);
insert into t.ids select 'ms2', public.enregistrer_mandat_sepa(t.id('bail_2'), 'Locataire 2', 'chiffre-2', '4000', current_date - 20);
select t.vaut('chaque mandat reçoit une référence unique (RUM)', $$select count(distinct rum) || '/' || bool_and(rum ~ '^QT-[0-9A-F]{12}$') from public.mandats_sepa_visibles$$, '2/true');
insert into t.ids select 'ms1b', public.enregistrer_mandat_sepa(t.id('bail_1'), 'Locataire 1', 'chiffre-1-bis', '5000', current_date);
select t.vaut('un nouveau mandat remplace l''ancien, qui est révoqué',
  $$select string_agg(statut, ',' order by created_at) from public.mandats_sepa_visibles where bail_id = t.id('bail_1')$$, 'revoque,actif');
select t.refuse('mandat signé dans le futur', $$select public.enregistrer_mandat_sepa(t.id('bail_3'), 'X', 'c', '1', current_date + 1)$$, 'GF050');

-- Ordre de prélèvements : ce qui est dû à la date, pour les baux qui ont un mandat actif -----------
select public.enregistrer_paiement(t.id('bail_2'), 30000, current_date, 'virement', 'locataire', null);
insert into t.ids select 'ordre1', public.creer_ordre_prelevements(t.id('org_chloe'), current_date);
select t.vaut('deux lignes : le bail sans mandat n''est pas prélevé', $$select nb || '/' || type || '/' || statut from public.ordres_sepa where id = t.id('ordre1')$$, '2/prelevement/genere');
select t.vaut('chaque ligne porte le reste dû à la date (déduction faite du paiement déjà reçu)',
  $$select string_agg(montant_cents::text, ',' order by montant_cents) from public.ordres_sepa_lignes where ordre_id = t.id('ordre1')$$, '100000,170000');
select t.vaut('le total de l''ordre est la somme des lignes', $$select total_cents from public.ordres_sepa where id = t.id('ordre1')$$, '270000');
select t.refuse('un second ordre tant que le premier est en attente', $$select public.creer_ordre_prelevements(t.id('org_chloe'), current_date)$$, 'GF050');
select t.vaut('tant que l''ordre n''est pas comptabilisé, aucun paiement n''est enregistré',
  $$select count(*) from public.paiements where mode = 'prelevement'$$, '0');

select t.lignes('comptabilisation : la banque a exécuté les prélèvements', $$select public.comptabiliser_ordre(t.id('ordre1'))$$, 1);
select t.vaut('un paiement par ligne, en mode prélèvement', $$select count(*) || '/' || sum(montant_cents) from public.paiements where mode = 'prelevement'$$, '2/270000');
select t.vaut('les loyers prélevés sont soldés', $$select solde_cents from public.baux_soldes where bail_id = t.id('bail_1')$$,
  (select (sum(total_cents) - 100000)::text from public.echeances where bail_id = t.id('bail_1')));
select t.refuse('comptabiliser deux fois', $$select public.comptabiliser_ordre(t.id('ordre1'))$$, 'GF050');
select t.refuse('rien à prélever : pas d''ordre vide', $$select public.creer_ordre_prelevements(t.id('org_chloe'), current_date)$$, 'GF050');

-- Rejet d'un prélèvement : l'annulation du paiement suffit (lot 4) -----------------------------------
select t.lignes('rejet : le paiement est annulé',
  $$select public.annuler_paiement((select paiement_id from public.ordres_sepa_lignes where ordre_id = t.id('ordre1') and bail_id = t.id('bail_1')), 'Rejet de prélèvement')$$, 1);
insert into t.ids select 'ordre2', public.creer_ordre_prelevements(t.id('org_chloe'), current_date);
select t.vaut('le loyer rejeté est représenté au prélèvement suivant', $$select nb || '/' || total_cents from public.ordres_sepa where id = t.id('ordre2')$$, '1/100000');
select t.lignes('un ordre en attente s''annule', $$select public.annuler_ordre(t.id('ordre2'))$$, 1);
select t.refuse('un ordre comptabilisé ne s''annule pas', $$select public.annuler_ordre(t.id('ordre1'))$$, 'GF050');

-- Ordre de virements : les reversements des comptes rendus validés -------------------------------------
insert into t.ids select 'crg', public.valider_crg(t.id('mandat'), t.mois(-1), current_date);
select t.refuse('propriétaire sans IBAN : pas de virement', $$select public.creer_ordre_virements(t.id('org_chloe'), current_date + 2)$$, 'GF050');
select t.lignes('IBAN du propriétaire', $$select public.enregistrer_iban_proprietaire(t.id('prop'), 'chiffre-prop', '7777')$$, 1);
insert into t.ids select 'ordre3', public.creer_ordre_virements(t.id('org_chloe'), current_date + 2);
select t.vaut('un virement par compte rendu, du montant reversé',
  $$select o.nb || '/' || (o.total_cents = c.reversement_cents) || '/' || o.type from public.ordres_sepa o, public.crg c where o.id = t.id('ordre3') and c.id = t.id('crg')$$, '1/true/virement');
select t.refuse('un compte rendu ne se vire pas deux fois', $$select public.creer_ordre_virements(t.id('org_chloe'), current_date + 2)$$, 'GF050');
select t.refuse('un compte rendu en cours de virement ne s''annule pas', $$select public.annuler_crg(t.id('crg'))$$, 'GF041');
select t.vaut('les numéros d''ordre se suivent', $$select string_agg(numero::text, ',' order by numero) from public.ordres_sepa$$, '1,2,3');

-- Cloisonnement, rôles, offre ---------------------------------------------------------------------------
select t.connecter(t.id('emma'));
select t.vaut('le lecteur voit les ordres', $$select count(*) from public.ordres_sepa$$, '3');
select t.refuse('mais n''en crée pas', $$select public.creer_ordre_prelevements(t.id('org_chloe'), current_date)$$, '42501');
select t.refuse('ni ne lit les IBAN chiffrés des locataires', $$select iban_chiffre from public.mandats_sepa$$);
select t.connecter(t.id('alice'));
select t.vaut('un autre compte ne voit rien',
  $$select (select count(*) from public.ordres_sepa) + (select count(*) from public.ordres_sepa_lignes) + (select count(*) from public.mandats_sepa_visibles) + (select count(*) from public.coordonnees_bancaires_visibles)$$, '0');
select t.refuse('les prélèvements font partie de l''offre Pro', $$select public.enregistrer_coordonnees_bancaires(t.id('org_alice'), 'Alice', 'c', '1', 'FR00ZZZ000000')$$, 'GF004');
select t.refuse('un autre compte ne lit pas les données d''un ordre', $$select public.donnees_ordre(t.id('ordre1'))$$, '42501');
