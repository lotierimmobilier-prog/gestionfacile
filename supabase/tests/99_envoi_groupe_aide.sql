-- Envoi groupé du 25 et aide au logement : sélection des baux, mémoire du dernier montant, droits.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'Studio groupé') returning id)
insert into t.ids select 'bail', public.creer_location(t.id('org_alice'), l.id, '{"prenom":"Camille","nom":"Durand","email":"camille@exemple.test"}', jsonb_build_object('type', 'vide', 'date_debut', date_trunc('month', current_date)::date - 60, 'loyer_cents', 65000, 'charges_cents', 5000)) from l;

-- Aide : mémoire du dernier montant versé par la CAF
select t.vaut('aucune aide au départ', $$select aide_cents from public.baux where id = t.id('bail')$$, '0');
select public.enregistrer_paiement(t.id('bail'), 25000, current_date - 3, 'virement', 'caf', 'Versement CAF');
select t.vaut('un versement de la CAF devient la prévision du mois suivant', $$select aide_organisme || '/' || aide_cents from public.baux where id = t.id('bail')$$, 'caf/25000');
select public.enregistrer_paiement(t.id('bail'), 40000, current_date - 2, 'virement', 'locataire', 'Locataire');
select t.vaut('un paiement du locataire ne change pas l''aide', $$select aide_cents from public.baux where id = t.id('bail')$$, '25000');
select t.refuse('une aide sans organisme', $$select public.regler_aide_logement(t.id('bail'), null, 10000)$$, 'GF270');
select t.refuse('une aide hors bornes', $$select public.regler_aide_logement(t.id('bail'), 'caf', 400000)$$, 'GF270');
select public.regler_aide_logement(t.id('bail'), 'msa', 18000);
select t.vaut('saisie à la main', $$select aide_organisme || '/' || aide_cents from public.baux where id = t.id('bail')$$, 'msa/18000');
select public.regler_aide_logement(t.id('bail'), null, 0);
select t.vaut('mettre zéro efface l''organisme', $$select coalesce(aide_organisme, 'aucun') || '/' || aide_cents from public.baux where id = t.id('bail')$$, 'aucun/0');

-- Envoi groupé : offre payante, désactivé par défaut
select t.refuse('offre gratuite : pas d''envoi groupé', $$select public.regler_envoi_groupe(t.id('org_alice'), true)$$, 'GF004');
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
select public.generer_echeances_toutes();
select t.vaut('désactivé : rien à envoyer', $$select count(*) from public.envois_groupes_a_faire((date_trunc('month', current_date) + interval '24 days')::date)$$, '0');
select t.connecter(t.id('alice'));
select public.regler_envoi_groupe(t.id('org_alice'), true);
select t.role('postgres');
update public.reglages_envois set actif_depuis = current_date - 90 where organisation_id = t.id('org_alice');
-- les échéances du mois suivant existent : on les fabrique pour l'essai, sans dépendre de la date du jour
select private.generer_echeances_bail(t.id('bail'), (date_trunc('month', current_date) + interval '1 month 10 days')::date);
select t.role('service_role');
select t.vaut('avant le 25 : rien', $$select count(*) from public.envois_groupes_a_faire((date_trunc('month', current_date) + interval '23 days')::date)$$, '0');
select t.vaut('le 25 : le bail est à servir', $$select count(*) from public.envois_groupes_a_faire((date_trunc('month', current_date) + interval '24 days')::date) where bail_id = t.id('bail')$$, '1');
select t.vaut('le 28 aussi (rattrapage)', $$select count(*) from public.envois_groupes_a_faire((date_trunc('month', current_date) + interval '27 days')::date) where bail_id = t.id('bail')$$, '1');
insert into public.envois_emails (organisation_id, bail_id, nature, reference_id, destinataire, objet, statut) values (t.id('org_alice'), t.id('bail'), 'groupe', t.id('bail'), 'camille@exemple.test', 'x', 'envoye');
select t.vaut('servi ce mois-ci : il ne revient pas', $$select count(*) from public.envois_groupes_a_faire((date_trunc('month', current_date) + interval '24 days')::date) where bail_id = t.id('bail')$$, '0');
select t.vaut('l''avis et la quittance séparés sont suspendus', $$select count(*) from public.envois_auto_a_faire() where bail_id = t.id('bail')$$, '0');

-- Droits
select t.connecter(t.id('bruno'));
select t.refuse('un autre compte ne règle pas l''aide', $$select public.regler_aide_logement(t.id('bail'), 'caf', 1000)$$, '42501');
select t.refuse('ni l''envoi groupé', $$select public.regler_envoi_groupe(t.id('org_alice'), false)$$, '42501');
select t.refuse('un utilisateur n''appelle pas la liste des envois', $$select * from public.envois_groupes_a_faire()$$, '42501');

-- IBAN pour l'attestation CAF : le propriétaire seul
select t.role('service_role');
insert into public.coordonnees_paiement (organisation_id, titulaire, iban_chiffre, iban_fin) values (t.id('org_alice'), 'Alice', 'xxxxxxxxxxxxxxxxxxxxxxxx', '1234');
select t.connecter(t.id('alice'));
select t.vaut('le propriétaire reçoit l''IBAN chiffré', $$select public.iban_chiffre_pour_attestation(t.id('org_alice'))$$, 'xxxxxxxxxxxxxxxxxxxxxxxx');
select t.connecter(t.id('bruno'));
select t.refuse('un autre compte non', $$select public.iban_chiffre_pour_attestation(t.id('org_alice'))$$, '42501');
