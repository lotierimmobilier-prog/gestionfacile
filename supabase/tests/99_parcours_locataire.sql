-- Parcours du locataire : où payer, avis d'échéance et quittance automatiques.
create table t.memo (cle text primary key, v text);
grant all on t.memo to anon, authenticated;
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'A'), (t.id('org_alice'), 'B'), (t.id('org_alice'), 'C') returning id, designation)
insert into t.ids select 'lot_' || lower(designation), id from l;
-- A : loyer à venir dans 3 jours (avis) ; B : loyer payé (quittance) ; C : pas d'adresse e-mail.
insert into t.ids select 'bail_a', public.creer_location(t.id('org_alice'), t.id('lot_a'), '{"nom":"Durand","email":"durand@exemple.test"}',
  jsonb_build_object('type', 'vide', 'date_debut', current_date - 27, 'loyer_cents', 60000, 'jour_echeance', extract(day from current_date + 3)::int));
insert into t.ids select 'bail_b', public.creer_location(t.id('org_alice'), t.id('lot_b'), '{"nom":"Petit","email":"petit@exemple.test"}', jsonb_build_object('type', 'vide', 'date_debut', current_date - 3, 'loyer_cents', 45000));
select public.enregistrer_paiement(t.id('bail_b'), 45000, current_date, 'virement', 'locataire', null);
insert into t.ids select 'bail_c', public.creer_location(t.id('org_alice'), t.id('lot_c'), '{"nom":"Sans"}', jsonb_build_object('type', 'vide', 'date_debut', current_date - 3, 'loyer_cents', 40000));
select public.enregistrer_paiement(t.id('bail_c'), 40000, current_date, 'virement', 'locataire', null);

-- Coordonnées de paiement : toutes les offres, l'IBAN n'est jamais lisible depuis le navigateur.
select public.enregistrer_coordonnees_paiement(t.id('org_alice'), ' Alice Martin ', repeat('c', 40), '7890');
select t.vaut('le titulaire et la fin de l''IBAN sont visibles', $$select titulaire || '/' || iban_fin from public.coordonnees_paiement_visibles$$, 'Alice Martin/7890');
select t.refuse('mais pas l''IBAN chiffré', $$select iban_chiffre from public.coordonnees_paiement$$);
select t.refuse('un IBAN illisible', $$select public.enregistrer_coordonnees_paiement(t.id('org_alice'), 'Alice', 'x', '7890')$$, 'GF120');
select t.refuse('un titulaire vide', $$select public.enregistrer_coordonnees_paiement(t.id('org_alice'), ' ', repeat('c', 40), '7890')$$, 'GF120');
select public.enregistrer_coordonnees_paiement(t.id('org_alice'), 'Alice Martin', repeat('d', 40), '1111');
select t.vaut('un nouvel enregistrement remplace l''ancien', $$select count(*) || '/' || max(iban_fin) from public.coordonnees_paiement_visibles$$, '1/1111');
select t.connecter(t.id('bruno'));
select t.vaut('un autre compte ne voit rien', $$select count(*) from public.coordonnees_paiement_visibles$$, '0');
select t.refuse('ni ne les modifie', $$select public.enregistrer_coordonnees_paiement(t.id('org_alice'), 'X', repeat('c', 40), '7890')$$, '42501');
select t.connecter(t.id('denis'));
select t.refuse('le lecteur ne les modifie pas', $$select public.enregistrer_coordonnees_paiement(t.id('org_alice'), 'X', repeat('c', 40), '7890')$$, '42501');

-- Le locataire les reçoit avec son lien, toujours chiffrées.
select t.connecter(t.id('alice'));
insert into t.memo select 'jeton', public.creer_acces_locataire(t.id('bail_a'));
select t.role('anon');
select t.vaut('l''espace du locataire porte le compte où payer, chiffré', $$select (public.espace_locataire((select v from t.memo where cle = 'jeton')) -> 'paiement' ->> 'titulaire') || '/' || ((public.espace_locataire((select v from t.memo where cle = 'jeton')) -> 'paiement' ->> 'iban_chiffre') = repeat('d', 40))$$, 'Alice Martin/true');

-- Envois automatiques : offre payante, désactivés par défaut, jamais pour du passé.
select t.connecter(t.id('alice'));
select t.connecter(t.id('bruno'));
select t.refuse('offre gratuite : pas d''envoi automatique', $$select public.regler_envois(t.id('org_bruno'), true, 5, true)$$, 'GF004');
select t.connecter(t.id('alice'));
select t.refuse('un délai absurde', $$select public.regler_envois(t.id('org_alice'), false, 40, false)$$, 'GF120');
select public.regler_envois(t.id('org_alice'), false, 5, false);
select t.role('service_role');
select t.vaut('rien n''est à envoyer tant que l''option est coupée', $$select count(*) from public.envois_auto_a_faire()$$, '0');
select t.connecter(t.id('alice'));
select public.regler_envois(t.id('org_alice'), true, 5, true);
select t.vaut('l''activation est datée', $$select actif_depuis = current_date from public.reglages_envois$$, 'true');
select t.refuse('un utilisateur ne lance pas le passage du serveur', $$select * from public.envois_auto_a_faire()$$, '42501');
select t.role('service_role');
select t.vaut('un avis pour le loyer qui tombe dans 3 jours', $$select count(*) from public.envois_auto_a_faire() where nature = 'avis' and bail_id = t.id('bail_a')$$, '1');
select t.vaut('une quittance pour le loyer soldé', $$select count(*) from public.envois_auto_a_faire() where nature = 'quittance' and bail_id = t.id('bail_b')$$, '1');
select t.vaut('rien pour le locataire sans adresse e-mail', $$select count(*) from public.envois_auto_a_faire() where bail_id = t.id('bail_c')$$, '0');
-- Un envoi réussi ne revient pas ; un échec est retenté trois fois au plus.
insert into public.envois_emails (organisation_id, bail_id, nature, reference_id, destinataire, objet, statut)
  select t.id('org_alice'), t.id('bail_b'), 'quittance', echeance_id, 'petit@exemple.test', 'x', 'echec' from public.envois_auto_a_faire() where nature = 'quittance';
select t.vaut('après un échec, la quittance est retentée', $$select count(*) from public.envois_auto_a_faire() where nature = 'quittance'$$, '1');
insert into public.envois_emails (organisation_id, bail_id, nature, reference_id, destinataire, objet, statut)
  select t.id('org_alice'), t.id('bail_b'), 'quittance', echeance_id, 'petit@exemple.test', 'x', 'echec' from public.envois_auto_a_faire() where nature = 'quittance';
insert into public.envois_emails (organisation_id, bail_id, nature, reference_id, destinataire, objet, statut)
  select t.id('org_alice'), t.id('bail_b'), 'quittance', echeance_id, 'petit@exemple.test', 'x', 'echec' from public.envois_auto_a_faire() where nature = 'quittance';
select t.vaut('mais plus après trois échecs', $$select count(*) from public.envois_auto_a_faire() where nature = 'quittance'$$, '0');
insert into public.envois_emails (organisation_id, bail_id, nature, reference_id, destinataire, objet, statut)
  select t.id('org_alice'), bail_id, 'avis', echeance_id, 'durand@exemple.test', 'x', 'envoye' from public.envois_auto_a_faire() where nature = 'avis';
select t.vaut('un avis envoyé ne revient jamais', $$select count(*) from public.envois_auto_a_faire() where nature = 'avis'$$, '0');
-- Une échéance antérieure à l'activation n'est jamais concernée.
update public.reglages_envois set actif_depuis = current_date + 10 where organisation_id = t.id('org_alice');
select t.vaut('rien pour le passé : activer l''option ne renvoie aucun vieux document', $$select count(*) from public.envois_auto_a_faire()$$, '0');
-- Retour à l'offre gratuite : plus d'envoi.
update public.reglages_envois set actif_depuis = current_date where organisation_id = t.id('org_alice');
update public.abonnements set plan_code = 'gratuit' where organisation_id = t.id('org_alice');
select t.vaut('offre redevenue gratuite : plus d''envoi', $$select count(*) from public.envois_auto_a_faire()$$, '0');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');

-- Traces des nouvelles natures d'envoi.
select t.connecter(t.id('alice'));
select t.vaut('le lien de l''espace locataire se trace', $$select (public.tracer_envoi(t.id('bail_a'), 'espace', t.id('bail_a'), 'durand@exemple.test', 'Votre espace', true)) is not null$$, 'true');
select t.refuse('une trace d''espace pointe sur le bail', $$select public.tracer_envoi(t.id('bail_a'), 'espace', t.id('bail_b'), 'durand@exemple.test', 'x', true)$$, 'GF090');
