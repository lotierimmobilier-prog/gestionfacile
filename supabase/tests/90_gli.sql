-- Édition Pro — garantie des loyers impayés (GLI) : contrat, adhésions, cotisation mensuelle, paiement.
create function t.mois(p int) returns date language sql stable as $$ select (date_trunc('month', current_date) + make_interval(months => p))::date $$;
grant execute on all functions in schema t to authenticated;

select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('chloe'));
insert into t.ids select 'org_chloe', public.creer_organisation('Agence Chloé', 'agence');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_chloe'), t.id('denis'), 'lecteur');

select t.connecter(t.id('chloe'));
insert into t.ids select 'prop', public.creer_proprietaire(t.id('org_chloe'), '{"nom":"Dupont"}');
insert into t.ids select 'mandat', public.creer_mandat(t.id('prop'), current_date - 100, 7, 20);
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_chloe'), 'Lot 1'), (t.id('org_chloe'), 'Lot 2'), (t.id('org_chloe'), 'Lot 3') returning id, designation)
insert into t.ids select 'lot_' || right(designation, 1), id from l;
select public.rattacher_lot(t.id('lot_1'), t.id('mandat')), public.rattacher_lot(t.id('lot_2'), t.id('mandat'));
-- Bail 1 : 800 + 60 ; bail 2 : 500 ; bail 3 (hors mandat) : 400.
insert into t.ids select 'bail_1', public.creer_location(t.id('org_chloe'), t.id('lot_1'), '{"nom":"Martin"}', jsonb_build_object('type', 'vide', 'date_debut', t.mois(-1), 'loyer_cents', 80000, 'charges_cents', 6000));
insert into t.ids select 'bail_2', public.creer_location(t.id('org_chloe'), t.id('lot_2'), '{"nom":"Petit"}', jsonb_build_object('type', 'vide', 'date_debut', t.mois(-1), 'loyer_cents', 50000));
insert into t.ids select 'bail_3', public.creer_location(t.id('org_chloe'), t.id('lot_3'), '{"nom":"Roux"}', jsonb_build_object('type', 'vide', 'date_debut', t.mois(-1), 'loyer_cents', 40000));

-- Contrat et adhésions ---------------------------------------------------------------
insert into t.ids select 'contrat', public.creer_contrat_gli(t.id('org_chloe'), 'Assureur Recette', 'GLI-2026-001', 2.50, t.mois(-1));
select t.refuse('taux de cotisation hors bornes', $$select public.creer_contrat_gli(t.id('org_chloe'), 'X', 'Y', 25, current_date)$$, 'GF060');
select t.lignes('adhésion de deux baux au contrat', $$select public.adherer_gli(t.id('bail_1'), t.id('contrat'), t.mois(-1)), public.adherer_gli(t.id('bail_3'), t.id('contrat'), t.mois(-1))$$, 1);
select t.refuse('un bail n''adhère qu''une fois', $$select public.adherer_gli(t.id('bail_1'), t.id('contrat'), t.mois(-1))$$, 'GF060');

-- Cotisation du mois dernier : 2,5 % du loyer charges comprises des baux adhérents -----------
select t.vaut('simulation : 860 € et 400 € d''assiette, 21,50 € et 10,00 € de cotisation',
  $$select (s ->> 'nb') || '/' || (s ->> 'assiette_cents') || '/' || (s ->> 'total_cents') from public.simuler_cotisation_gli(t.id('contrat'), t.mois(-1)) s$$, '2/126000/3150');
select t.vaut('le bail non adhérent n''y figure pas',
  $$select count(*) from jsonb_array_elements(public.simuler_cotisation_gli(t.id('contrat'), t.mois(-1)) -> 'lignes') l where l ->> 'bail_id' = t.id('bail_2')::text$$, '0');
insert into t.ids select 'cot', public.valider_cotisation_gli(t.id('contrat'), t.mois(-1));
select t.vaut('cotisation validée', $$select statut || '/' || total_cents || '/' || nb from public.cotisations_gli where id = t.id('cot')$$, 'calculee/3150/2');
select t.refuse('une seule cotisation par contrat et par mois', $$select public.valider_cotisation_gli(t.id('contrat'), t.mois(-1))$$, 'GF060');
select t.vaut('due à l''assureur', $$select -solde_cents from public.soldes_comptes where numero = '401'$$, '3150');
select t.vaut('la part du logement sous mandat est au débit du propriétaire',
  $$select sum(l.debit_cents) from public.ecriture_lignes l join public.comptes c on c.id = l.compte_id join public.ecritures e on e.id = l.ecriture_id
     where c.numero = '404' and e.origine_type = 'cotisation_gli'$$, '2150');
select t.vaut('la part du logement hors mandat est une charge d''assurance de l''agence', $$select solde_cents from public.soldes_comptes where numero = '616'$$, '1000');

-- Résiliation en cours de route
select t.lignes('résiliation de l''adhésion du bail 3 à la fin du mois dernier', $$select public.resilier_gli(t.id('bail_3'), (t.mois(0) - 1))$$, 1);
select t.vaut('le mois suivant, seul le bail 1 cotise', $$select (s ->> 'nb') || '/' || (s ->> 'total_cents') from public.simuler_cotisation_gli(t.id('contrat'), t.mois(0)) s$$, '1/2150');

-- Le compte rendu du propriétaire déduit sa cotisation ---------------------------------------
select public.enregistrer_paiement(t.id('bail_1'), 86000, t.mois(-1) + 2, 'virement', 'locataire', null);
select t.vaut('CRG : 860 € encaissés, honoraires 60,20 + 12,04, GLI 21,50, net 766,26 €',
  $$select (s ->> 'encaisse_cents') || '/' || (s ->> 'gli_cents') || '/' || (s ->> 'net_cents') from public.simuler_crg(t.id('mandat'), t.mois(-1), (t.mois(0) - 1)) s$$, '86000/2150/76626');
insert into t.ids select 'crg', public.valider_crg(t.id('mandat'), t.mois(-1), (t.mois(0) - 1));
select t.vaut('le CRG validé garde la cotisation', $$select gli_cents || '/' || reversement_cents from public.crg where id = t.id('crg')$$, '2150/76626');

-- Paiement de la cotisation à l'assureur --------------------------------------------------------
select t.refuse('paiement daté dans le futur', $$select public.payer_cotisation_gli(t.id('cot'), current_date + 1)$$, 'GF060');
select t.lignes('paiement de la cotisation du mois', $$select public.payer_cotisation_gli(t.id('cot'), current_date)$$, 1);
select t.vaut('l''assureur est soldé', $$select solde_cents from public.soldes_comptes where numero = '401'$$, '0');
select t.vaut('chaque part sort de sa banque : fonds mandants et compte de l''agence',
  $$select (select sum(l.credit_cents) from public.ecriture_lignes l join public.comptes c on c.id = l.compte_id join public.ecritures e on e.id = l.ecriture_id where c.numero = '5121' and e.origine_type = 'paiement_gli')
        || '/' || (select sum(l.credit_cents) from public.ecriture_lignes l join public.comptes c on c.id = l.compte_id join public.ecritures e on e.id = l.ecriture_id where c.numero = '512' and e.origine_type = 'paiement_gli')$$, '2150/1000');
select t.refuse('payer deux fois', $$select public.payer_cotisation_gli(t.id('cot'), current_date)$$, 'GF060');
select t.refuse('une cotisation payée ne s''annule pas', $$select public.annuler_cotisation_gli(t.id('cot'))$$, 'GF060');
insert into t.ids select 'cot2', public.valider_cotisation_gli(t.id('contrat'), t.mois(0));
select t.lignes('une cotisation non payée s''annule', $$select public.annuler_cotisation_gli(t.id('cot2'))$$, 1);
select t.vaut('la balance est équilibrée', $$select sum(solde_cents) from public.soldes_comptes$$, '0');

-- Marge de l'agence : facturée au propriétaire, jamais payée à l'assureur ----------------------------
select t.refuse('une marge négative', $$select public.regler_marge_gli(t.id('contrat'), -1)$$, 'GF060');
select t.refuse('un taux facturé au-delà de 15 %', $$select public.regler_marge_gli(t.id('contrat'), 13)$$, 'GF060');
select public.regler_marge_gli(t.id('contrat'), 1.00);
select t.vaut('simulation : cotisation 21,50 €, facturé 30,10 €, marge 8,60 €',
  $$select (s ->> 'total_cents') || '/' || (s ->> 'facture_cents') || '/' || (s ->> 'marge_cents') from public.simuler_cotisation_gli(t.id('contrat'), t.mois(0)) s$$, '2150/3010/860');
insert into t.ids select 'cot3', public.valider_cotisation_gli(t.id('contrat'), t.mois(0));
select t.vaut('le propriétaire est débité du facturé', $$select sum(l.debit_cents) from public.ecriture_lignes l join public.comptes c on c.id = l.compte_id join public.ecritures e on e.id = l.ecriture_id where c.numero = '404' and e.origine_id = t.id('cot3')$$, '3010');
select t.vaut('l''assureur est dû du seul montant du contrat', $$select -solde_cents from public.soldes_comptes where numero = '401'$$, '2150');
select t.vaut('la marge est constatée en produit', $$select -solde_cents from public.soldes_comptes where numero = '7062'$$, '860');
select t.vaut('la cotisation garde facturé et marge', $$select total_cents || '/' || facture_cents || '/' || marge_cents from public.cotisations_gli where id = t.id('cot3')$$, '2150/3010/860');
select public.regler_marge_gli(t.id('contrat'), 0);
select t.vaut('changer la marge ne touche pas une cotisation déjà établie', $$select facture_cents from public.cotisations_gli where id = t.id('cot3')$$, '3010');
select public.payer_cotisation_gli(t.id('cot3'), current_date);
select t.vaut('l''assureur est payé sans la marge', $$select solde_cents from public.soldes_comptes where numero = '401'$$, '0');
select t.vaut('la balance reste équilibrée avec la marge', $$select sum(solde_cents) from public.soldes_comptes$$, '0');

-- Cloisonnement, rôles, offre ---------------------------------------------------------------------
select t.connecter(t.id('denis'));
select t.vaut('le lecteur consulte contrats et cotisations', $$select (select count(*) from public.contrats_gli) || '/' || (select count(*) from public.cotisations_gli)$$, '1/3');
select t.refuse('mais ne valide pas de cotisation', $$select public.valider_cotisation_gli(t.id('contrat'), t.mois(1))$$, '42501');
select t.connecter(t.id('alice'));
select t.vaut('un autre compte ne voit rien',
  $$select (select count(*) from public.contrats_gli) + (select count(*) from public.adhesions_gli) + (select count(*) from public.cotisations_gli)$$, '0');
select t.refuse('la GLI pour compte fait partie de l''offre Pro', $$select public.creer_contrat_gli(t.id('org_alice'), 'X', 'Y', 2.5, current_date)$$, 'GF004');
select t.refuse('ni ne paie une cotisation de l''agence', $$select public.payer_cotisation_gli(t.id('cot2'), current_date)$$, '42501');
