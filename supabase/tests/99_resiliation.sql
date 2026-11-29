-- Résiliation : seul le titulaire, retour à l'offre gratuite, données conservées.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'gestionnaire');
update public.abonnements set plan_code = 'plus', statut = 'actif' where organisation_id = t.id('org_alice');
select t.connecter(t.id('alice'));
insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'Lilas');
select t.connecter(t.id('bruno'));
select t.refuse('un autre compte ne résilie pas l''abonnement d''Alice', $$select public.resilier_abonnement(t.id('org_alice'))$$, '42501');
select t.connecter(t.id('denis'));
select t.refuse('un gestionnaire non plus : seul le titulaire', $$select public.resilier_abonnement(t.id('org_alice'))$$, '42501');
select t.connecter(t.id('alice'));
select public.resilier_abonnement(t.id('org_alice'));
select t.vaut('le compte repasse à l''offre gratuite', $$select plan_code || '/' || statut from public.abonnements where organisation_id = t.id('org_alice')$$, 'gratuit/actif');
select t.vaut('les données sont conservées', $$select count(*) from public.lots where organisation_id = t.id('org_alice')$$, '1');
select t.refuse('rien à résilier sur l''offre gratuite', $$select public.resilier_abonnement(t.id('org_alice'))$$, 'GF005');
