-- Appels de loyer lancés à la main : trace d'un envoi groupé, coordonnées de paiement pour l'envoi.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
update public.abonnements set plan_code = 'plus' where organisation_id in (t.id('org_alice'), t.id('org_bruno'));
select t.connecter(t.id('alice'));
insert into public.lots (organisation_id, designation, adresse, code_postal, ville) values (t.id('org_alice'), 'Lilas', '12 rue des Lilas', '69003', 'Lyon');
insert into t.ids select 'bail_a', public.creer_location(t.id('org_alice'), (select id from public.lots where designation = 'Lilas'), '{"nom":"Durand","email":"d@exemple.test"}', jsonb_build_object('type', 'vide', 'date_debut', current_date, 'loyer_cents', 60000));
insert into t.ids select 'ech_a', (select id from public.echeances where bail_id = t.id('bail_a') order by periode_debut limit 1);
select public.enregistrer_coordonnees_paiement(t.id('org_alice'), 'Alice Test', repeat('c', 30), '0164');

select t.vaut('une trace « groupe » s''écrit pour une échéance de la location', $$select (public.tracer_envoi(t.id('bail_a'), 'groupe', t.id('ech_a'), 'd@exemple.test', 'Quittance et appel de loyer', true)) is not null$$, 'true');
select t.vaut('elle est journalisée', $$select statut || '/' || nature from public.envois_emails where bail_id = t.id('bail_a') and nature = 'groupe'$$, 'envoye/groupe');
select t.refuse('une échéance qui n''est pas de cette location est refusée', $$select public.tracer_envoi(t.id('bail_a'), 'groupe', gen_random_uuid(), 'd@exemple.test', 'x', true)$$, 'GF090');
select t.vaut('une personne qui gère lit les coordonnées pour l''envoi', $$select titulaire from public.coordonnees_paiement_pour_envoi(t.id('org_alice'))$$, 'Alice Test');
select t.connecter(t.id('bruno'));
select t.refuse('un autre compte ne les lit pas', $$select * from public.coordonnees_paiement_pour_envoi(t.id('org_alice'))$$, '42501');
select t.refuse('ni ne trace un envoi chez Alice', $$select public.tracer_envoi(t.id('bail_a'), 'groupe', t.id('ech_a'), 'd@exemple.test', 'x', true)$$, '42501');
select t.connecter(t.id('denis'));
select t.refuse('le lecteur ne les lit pas', $$select * from public.coordonnees_paiement_pour_envoi(t.id('org_alice'))$$, '42501');
