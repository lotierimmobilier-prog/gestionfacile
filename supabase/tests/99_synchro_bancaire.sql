-- Synchronisation bancaire : consentement, retour de la banque, import des opérations, doublon entre sources.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
select t.connecter(t.id('alice'));

select t.refuse('offre gratuite : pas de synchronisation bancaire', $$select public.demarrer_connexion_bancaire(t.id('org_alice'), 'Ma Banque', 'FR', repeat('a', 30), now() + interval '90 days')$$, 'GF004');
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
select t.connecter(t.id('alice'));

select t.refuse('une banque non choisie', $$select public.demarrer_connexion_bancaire(t.id('org_alice'), '  ', 'FR', repeat('a', 30), now() + interval '90 days')$$, 'GF110');
select t.refuse('un jeton trop court', $$select public.demarrer_connexion_bancaire(t.id('org_alice'), 'Ma Banque', 'FR', 'court', now() + interval '90 days')$$, 'GF110');
select t.refuse('un consentement de plus de 180 jours', $$select public.demarrer_connexion_bancaire(t.id('org_alice'), 'Ma Banque', 'FR', repeat('a', 30), now() + interval '400 days')$$, 'GF110');
insert into t.ids select 'cx', public.demarrer_connexion_bancaire(t.id('org_alice'), 'Ma Banque', 'fr', repeat('j', 30), now() + interval '90 days');
select t.vaut('le consentement est en attente', $$select statut || '/' || pays from public.connexions_bancaires_visibles where id = t.id('cx')$$, 'en_attente/FR');
select t.refuse('le jeton ne se lit pas dans la table', $$select jeton from public.connexions_bancaires$$);
select t.refuse('un jeton inconnu ne mène à rien', $$select public.finaliser_connexion_bancaire(repeat('z', 30), '[{"uid":"u1"}]')$$, 'GF110');

-- Un autre compte ne peut pas finaliser le consentement d'Alice avec son jeton.
select t.connecter(t.id('bruno'));
select t.refuse('le retour d''un autre utilisateur est refusé', $$select public.finaliser_connexion_bancaire(repeat('j', 30), '[{"uid":"u1","nom":"Compte","iban_fin":"1234"}]')$$, '42501');
select t.vaut('et il n''en voit aucune', $$select count(*) from public.connexions_bancaires_visibles$$, '0');
select t.connecter(t.id('alice'));
select t.refuse('une banque sans compte', $$select public.finaliser_connexion_bancaire(repeat('j', 30), '[]')$$, 'GF110');
select public.finaliser_connexion_bancaire(repeat('j', 30), '[{"uid":"u1","nom":"Compte courant","iban_fin":"1234"}]');
select t.vaut('la connexion est active', $$select statut || '/' || jsonb_array_length(comptes) from public.connexions_bancaires_visibles where id = t.id('cx')$$, 'active/1');
select t.refuse('le jeton ne sert qu''une fois', $$select public.finaliser_connexion_bancaire(repeat('j', 30), '[{"uid":"u1"}]')$$, 'GF110');

-- Le passage du serveur importe les opérations, sans doublon.
select t.refuse('un utilisateur ne lance pas le passage du serveur', $$select * from public.connexions_a_synchroniser()$$, '42501');
select t.refuse('ni l''import des opérations', $$select public.importer_operations_banque(t.id('cx'), '[]')$$, '42501');
select t.role('service_role');
select t.vaut('la connexion est à synchroniser', $$select count(*) from public.connexions_a_synchroniser()$$, '1');
select t.vaut('importer zéro opération ne crée rien', $$select (public.importer_operations_banque(t.id('cx'), '[]') ->> 'importees')$$, '0');
select t.vaut('deux opérations importées', $$select (public.importer_operations_banque(t.id('cx'), jsonb_build_array(
  jsonb_build_object('date', current_date - 4, 'libelle', 'VIR DURAND CAMILLE', 'montant_cents', 65000),
  jsonb_build_object('date', current_date - 3, 'libelle', 'VIR PETIT', 'montant_cents', 45000))) ->> 'importees')$$, '2');
select t.vaut('une relecture qui recouvre ne crée rien en double', $$select (public.importer_operations_banque(t.id('cx'), jsonb_build_array(
  jsonb_build_object('date', current_date - 4, 'libelle', 'VIR DURAND CAMILLE', 'montant_cents', 65000),
  jsonb_build_object('date', current_date - 1, 'libelle', 'NOUVEAU', 'montant_cents', 1000))) ->> 'importees')$$, '1');
select public.noter_synchro(t.id('cx'), null);
select t.vaut('la date de synchronisation est notée', $$select derniere_synchro is not null from public.connexions_bancaires where id = t.id('cx')$$, 'true');
select public.noter_synchro(t.id('cx'), 'La banque a répondu 500');
select t.vaut('une erreur est gardée, sans effacer la dernière réussite', $$select (derniere_erreur = 'La banque a répondu 500') and derniere_synchro is not null from public.connexions_bancaires where id = t.id('cx')$$, 'true');

-- Référence de la banque : elle identifie l'opération même si le libellé change d'une lecture à l'autre.
select t.vaut('une opération avec référence', $$select (public.importer_operations_banque(t.id('cx'), jsonb_build_array(
  jsonb_build_object('date', current_date - 2, 'libelle', 'VIR LIBELLE V1', 'montant_cents', 7000, 'reference', 'H1:REF-1'))) ->> 'importees')$$, '1');
select t.vaut('la même référence, libellé reformulé : pas de doublon', $$select (public.importer_operations_banque(t.id('cx'), jsonb_build_array(
  jsonb_build_object('date', current_date - 2, 'libelle', 'VIR LIBELLE V2 REFORMULE', 'montant_cents', 7000, 'reference', 'H1:REF-1'))) ->> 'doublons')$$, '1');
select t.vaut('deux références différentes le même jour, même somme et même libellé : deux lignes', $$select (public.importer_operations_banque(t.id('cx'), jsonb_build_array(
  jsonb_build_object('date', current_date - 2, 'libelle', 'VIR PAREIL', 'montant_cents', 3000, 'reference', 'H1:REF-2'),
  jsonb_build_object('date', current_date - 2, 'libelle', 'VIR PAREIL', 'montant_cents', 3000, 'reference', 'H1:REF-3'))) ->> 'importees')$$, '2');

-- Le même virement lu par un fichier : alerte de doublon avec l'opération déjà rapprochée.
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'A') returning id)
insert into t.ids select 'bail_a', public.creer_location(t.id('org_alice'), l.id, '{"nom":"Durand"}', jsonb_build_object('type', 'vide', 'date_debut', current_date - 40, 'loyer_cents', 65000)) from l;
insert into t.ids select 'ligne_api', id from public.releves_lignes where libelle = 'VIR DURAND CAMILLE';
select public.rapprocher_ligne(t.id('ligne_api'), t.id('bail_a'));
select public.importer_releve(t.id('org_alice'), 'releve.csv', 'csv', jsonb_build_array(jsonb_build_object('date', current_date - 4, 'libelle', 'VIR SEPA CAMILLE DURAND LOYER', 'montant_cents', 65000)));
insert into t.ids select 'ligne_csv', id from public.releves_lignes where libelle = 'VIR SEPA CAMILLE DURAND LOYER';
select t.refuse('le même virement lu depuis un fichier est signalé', $$select public.rapprocher_ligne(t.id('ligne_csv'), t.id('bail_a'))$$, 'GF100');
select t.refuse('un utilisateur ne peut pas se servir du format réservé au serveur', $$select public.importer_releve(t.id('org_alice'), 'x', 'banque', '[{"date":"2026-11-03","libelle":"x","montant_cents":100}]')$$, 'GF100');

-- Une autorisation retirée par le client ou expirée côté banque met la connexion en « expirée ».
select t.role('service_role');
select public.noter_synchro(t.id('cx'), 'Autorisation retirée', true);
select t.vaut('connexion expirée et motif gardé', $$select statut || '/' || derniere_erreur from public.connexions_bancaires where id = t.id('cx')$$, 'expiree/Autorisation retirée');
update public.connexions_bancaires set statut = 'active' where id = t.id('cx');
select t.connecter(t.id('alice'));

-- Déconnexion, cloisonnement, rôles.
select t.connecter(t.id('denis'));
select t.vaut('le lecteur voit la connexion', $$select count(*) from public.connexions_bancaires_visibles$$, '1');
select t.refuse('mais ne la déconnecte pas', $$select public.deconnecter_banque(t.id('cx'))$$, '42501');
select t.vaut('ni ne démarre de consentement', $$select public.peut_gerer_org(t.id('org_alice'))$$, 'false');
select t.connecter(t.id('alice'));
select public.deconnecter_banque(t.id('cx'));
select t.role('service_role');
select t.vaut('une banque déconnectée n''est plus synchronisée', $$select count(*) from public.connexions_a_synchroniser()$$, '0');
update public.connexions_bancaires set statut = 'active', valide_jusqu_au = now() - interval '1 day' where id = t.id('cx');
select t.vaut('un consentement échu n''est pas synchronisé et passe en expirée', $$select count(*) from public.connexions_a_synchroniser()$$, '0');
select t.vaut('statut expirée', $$select statut from public.connexions_bancaires where id = t.id('cx')$$, 'expiree');

-- Renouvellement : le nouveau consentement de la même banque remplace l'ancien.
select t.role('service_role');
update public.connexions_bancaires set statut = 'active', valide_jusqu_au = now() + interval '5 days' where id = t.id('cx');
select t.connecter(t.id('alice'));
insert into t.ids select 'cx2', public.demarrer_connexion_bancaire(t.id('org_alice'), 'Ma Banque', 'FR', repeat('r', 30), now() + interval '170 days');
select public.finaliser_connexion_bancaire(repeat('r', 30), '[{"uid":"u2","nom":"Compte courant","iban_fin":"1234"}]');
select t.vaut('l''ancien consentement est remplacé', $$select (select statut from public.connexions_bancaires_visibles where id = t.id('cx')) || '/' || (select statut from public.connexions_bancaires_visibles where id = t.id('cx2'))$$, 'revoquee/active');
