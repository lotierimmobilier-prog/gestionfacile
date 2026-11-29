-- Préavis du locataire : calcul de la fin, méthode, cloisonnement.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'Studio préavis') returning id)
insert into t.ids select 'bail', public.creer_location(t.id('org_alice'), l.id, '{"prenom":"Camille","nom":"Durand"}', jsonb_build_object('type', 'vide', 'date_debut', current_date - 400, 'loyer_cents', 65000, 'charges_cents', 0)) from l;
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'Meublé préavis') returning id)
insert into t.ids select 'bail_m', public.creer_location(t.id('org_alice'), l.id, '{"prenom":"Léa","nom":"Roux"}', jsonb_build_object('type', 'meuble', 'date_debut', current_date - 100, 'loyer_cents', 70000, 'charges_cents', 0)) from l;

select t.vaut('location vide : trois mois', $$select public.enregistrer_preavis(t.id('bail'), date '2026-01-31', 'lrar', false, null)$$, '2026-04-30');
select t.vaut('préavis réduit : un mois, sans déborder sur le mois suivant', $$select public.enregistrer_preavis(t.id('bail'), date '2026-01-31', 'main_propre', true, null)$$, '2026-02-28');
select t.vaut('un seul préavis par bail, le dernier saisi', $$select (select count(*) from public.preavis_recus where bail_id = t.id('bail')) || '/' || (select mode from public.preavis_recus where bail_id = t.id('bail'))$$, '1/main_propre');
select t.vaut('meublé : un mois', $$select public.enregistrer_preavis(t.id('bail_m'), date '2026-03-10', 'commissaire', false, null)$$, '2026-04-10');
select t.refuse('une date dans le futur', $$select public.enregistrer_preavis(t.id('bail'), current_date + 1, 'lrar', false, null)$$, 'GF290');
select t.refuse('une méthode inconnue (un simple e-mail ne vaut pas)', $$select public.enregistrer_preavis(t.id('bail'), current_date, 'email', false, null)$$, 'GF290');
select t.refuse('un courrier d''un autre compte', $$select public.enregistrer_preavis(t.id('bail'), current_date, 'lrar', false, gen_random_uuid())$$, 'GF290');
select public.retirer_preavis(t.id('bail'));
select t.vaut('retirer le préavis', $$select count(*) from public.preavis_recus where bail_id = t.id('bail')$$, '0');

select t.connecter(t.id('bruno'));
select t.vaut('un autre compte ne voit pas les préavis', $$select count(*) from public.preavis_recus$$, '0');
select t.refuse('ni ne les enregistre', $$select public.enregistrer_preavis(t.id('bail'), current_date, 'lrar', false, null)$$, '42501');
select t.refuse('ni ne les écrit directement', $$insert into public.preavis_recus (bail_id, organisation_id, recu_le, mode, fin_preavis) values (t.id('bail'), t.id('org_bruno'), current_date, 'lrar', current_date)$$, '42501');
