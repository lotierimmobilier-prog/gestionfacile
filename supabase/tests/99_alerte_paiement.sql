-- Alerte de paiement : sélection des paiements à annoncer, désactivation, droits.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'Studio alerte') returning id)
insert into t.ids select 'bail', public.creer_location(t.id('org_alice'), l.id, '{"prenom":"Hugo","nom":"Marty"}', jsonb_build_object('type', 'vide', 'date_debut', current_date - 20, 'loyer_cents', 90000, 'charges_cents', 0)) from l;
insert into t.ids select 'p1', public.enregistrer_paiement(t.id('bail'), 90000, current_date, 'virement', 'locataire', 'test');

select t.role('service_role');
select t.vaut('un nouveau paiement est à annoncer', $$select count(*) from public.paiements_a_annoncer() where bail_id = t.id('bail')$$, '1');
select public.marquer_paiements_annonces(array[t.id('p1')]);
select t.vaut('annoncé, il ne revient pas', $$select count(*) from public.paiements_a_annoncer() where bail_id = t.id('bail')$$, '0');

select t.connecter(t.id('alice'));
insert into t.ids select 'p2', public.enregistrer_paiement(t.id('bail'), 1000, current_date, 'virement', 'locataire', 'test2');
select public.regler_alerte_paiement(t.id('org_alice'), false);
select t.role('service_role');
select t.vaut('alerte désactivée : rien à annoncer', $$select count(*) from public.paiements_a_annoncer() where bail_id = t.id('bail')$$, '0');
select t.connecter(t.id('alice'));
select public.regler_alerte_paiement(t.id('org_alice'), true);
select t.role('service_role');
select t.vaut('réactivée : le paiement non annoncé revient', $$select count(*) from public.paiements_a_annoncer() where bail_id = t.id('bail')$$, '1');

select t.connecter(t.id('bruno'));
select t.refuse('un autre compte ne règle pas l''alerte', $$select public.regler_alerte_paiement(t.id('org_alice'), false)$$, '42501');
select t.refuse('un utilisateur ne lit pas les paiements à annoncer', $$select * from public.paiements_a_annoncer()$$, '42501');
select t.refuse('ni ne marque', $$select public.marquer_paiements_annonces(array[t.id('p2')])$$, '42501');
