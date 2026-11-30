-- Assurance habitation du locataire : suivi de l'attestation et rappel annuel.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values
  (t.id('org_alice'), 'A'), (t.id('org_alice'), 'B'), (t.id('org_alice'), 'C'), (t.id('org_alice'), 'D'), (t.id('org_alice'), 'G') returning id, designation)
insert into t.ids select 'lot_' || lower(designation), id from l;
-- a : entré il y a 60 jours, aucune attestation. b : entré il y a 10 jours. c : attestation qui finit dans 20 jours. d : attestation valable un an.
-- g : un garage entré il y a 60 jours (pas d'assurance d'habitation à suivre).
insert into t.ids select 'bail_' || x.nom, public.creer_location(t.id('org_alice'), t.id('lot_' || x.nom),
  jsonb_build_object('nom', 'Loc ' || x.nom, 'email', x.nom || '@exemple.test'),
  jsonb_build_object('type', x.type, 'date_debut', current_date - x.jours, 'loyer_cents', 60000))
  from (values ('a', 'vide', 60), ('b', 'vide', 10), ('c', 'meuble', 400), ('d', 'vide', 200), ('g', 'garage', 60)) x(nom, type, jours);
select public.noter_assurance(t.id('bail_c'), current_date + 20);
select public.noter_assurance(t.id('bail_d'), current_date + 365);

select t.vaut('aucune attestation, 60 jours après l''entrée : à demander', $$select count(*) from public.assurances_a_suivre where bail_id = t.id('bail_a')$$, '1');
select t.vaut('entré depuis 10 jours seulement : pas encore', $$select count(*) from public.assurances_a_suivre where bail_id = t.id('bail_b')$$, '0');
select t.vaut('attestation qui finit dans 20 jours : à renouveler', $$select count(*) from public.assurances_a_suivre where bail_id = t.id('bail_c')$$, '1');
select t.vaut('attestation valable un an : rien à faire', $$select count(*) from public.assurances_a_suivre where bail_id = t.id('bail_d')$$, '0');
select t.vaut('un garage n''est pas suivi', $$select count(*) from public.assurances_a_suivre where bail_id = t.id('bail_g')$$, '0');

-- Noter la date : la location sort de la liste ; l'effacer l'y remet.
select public.noter_assurance(t.id('bail_a'), current_date + 300);
select t.vaut('une attestation notée retire la location de la liste', $$select count(*) from public.assurances_a_suivre where bail_id = t.id('bail_a')$$, '0');
select public.noter_assurance(t.id('bail_a'), null);
select t.vaut('effacer la date la remet à demander', $$select count(*) from public.assurances_a_suivre where bail_id = t.id('bail_a')$$, '1');
select t.refuse('une date de fin trop lointaine', $$select public.noter_assurance(t.id('bail_a'), (current_date + interval '4 years')::date)$$, 'GF073');
select t.refuse('une date de fin trop ancienne', $$select public.noter_assurance(t.id('bail_a'), (current_date - interval '2 years')::date)$$, 'GF073');

-- Le rappel automatique est une option ; il demande l'offre avec envois automatiques.
select t.vaut('par défaut, aucun rappel automatique', $$select count(*) from public.reglages_alertes where organisation_id = t.id('org_alice') and rappel_assurance$$, '0');
select public.regler_rappel_assurance(t.id('org_alice'), true);
select t.vaut('l''option est enregistrée', $$select rappel_assurance from public.reglages_alertes where organisation_id = t.id('org_alice')$$, 'true');
select t.connecter(t.id('bruno'));
select t.refuse('offre gratuite : pas de rappel automatique', $$select public.regler_rappel_assurance(t.id('org_bruno'), true)$$, 'GF004');
select t.refuse('ni chez Alice', $$select public.regler_rappel_assurance(t.id('org_alice'), false)$$, '42501');
select t.refuse('ni noter une attestation chez Alice', $$select public.noter_assurance(t.id('bail_a'), current_date + 10)$$, '42501');
select t.vaut('un autre compte ne voit pas la liste d''Alice', $$select count(*) from public.assurances_a_suivre$$, '0');

-- Le bailleur peut aussi demander l'attestation à la main : la trace porte sur la location elle-même.
select t.connecter(t.id('alice'));
select t.vaut('la trace d''une demande manuelle s''écrit', $$select public.tracer_envoi(t.id('bail_b'), 'assurance', t.id('bail_b'), 'b@exemple.test', 'Attestation d''assurance', true) is not null$$, 'true');
select t.refuse('une trace qui ne porte pas sur la location est refusée', $$select public.tracer_envoi(t.id('bail_b'), 'assurance', gen_random_uuid(), 'b@exemple.test', 'x', true)$$, 'GF090');

-- Passage du serveur : qui rappeler.
select t.role('service_role');
select t.vaut('à rappeler : les deux locations à suivre', $$select count(*) from public.assurances_a_demander()$$, '2');
-- Un rappel parti : plus de rappel avant quatorze jours.
insert into public.envois_emails (organisation_id, bail_id, nature, reference_id, destinataire, objet, statut) values (t.id('org_alice'), t.id('bail_a'), 'assurance', t.id('bail_a'), 'a@exemple.test', 'Attestation d''assurance', 'envoye');
select t.vaut('un rappel vient de partir : la location n''est plus à rappeler', $$select count(*) from public.assurances_a_demander() where bail_id = t.id('bail_a')$$, '0');
select t.vaut('l''autre reste à rappeler', $$select count(*) from public.assurances_a_demander() where bail_id = t.id('bail_c')$$, '1');
-- Quinze jours plus tard : un deuxième rappel est permis ; au troisième envoi, on s'arrête.
update public.envois_emails set created_at = now() - interval '15 days' where bail_id = t.id('bail_a') and nature = 'assurance';
select t.vaut('quatorze jours passés : un deuxième rappel est permis', $$select count(*) from public.assurances_a_demander() where bail_id = t.id('bail_a')$$, '1');
insert into public.envois_emails (organisation_id, bail_id, nature, reference_id, destinataire, objet, statut) values (t.id('org_alice'), t.id('bail_a'), 'assurance', t.id('bail_a'), 'a@exemple.test', 'Attestation d''assurance', 'envoye');
update public.envois_emails set created_at = now() - interval '15 days' where bail_id = t.id('bail_a') and nature = 'assurance';
insert into public.envois_emails (organisation_id, bail_id, nature, reference_id, destinataire, objet, statut) values (t.id('org_alice'), t.id('bail_a'), 'assurance', t.id('bail_a'), 'a@exemple.test', 'Attestation d''assurance', 'envoye');
update public.envois_emails set created_at = now() - interval '15 days' where bail_id = t.id('bail_a') and nature = 'assurance';
select t.vaut('trois rappels envoyés : on s''arrête', $$select count(*) from public.assurances_a_demander() where bail_id = t.id('bail_a')$$, '0');
-- Sans option, rien à rappeler.
update public.reglages_alertes set rappel_assurance = false where organisation_id = t.id('org_alice');
select t.vaut('option désactivée : aucun rappel', $$select count(*) from public.assurances_a_demander()$$, '0');
