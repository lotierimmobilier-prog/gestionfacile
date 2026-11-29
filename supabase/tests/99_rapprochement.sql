-- Rapprochement bancaire : import dédoublonné, rapprochement qui crée le paiement, annulation qui libère la ligne.
create table t.memo (cle text primary key, v text);
grant all on t.memo to anon, authenticated;
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'A') returning id)
insert into t.ids select 'bail_a', public.creer_location(t.id('org_alice'), l.id, '{"nom":"Durand"}',
  jsonb_build_object('type', 'vide', 'date_debut', current_date - 40, 'loyer_cents', 60000, 'charges_cents', 5000)) from l;

select t.refuse('un relevé vide', $$select public.importer_releve(t.id('org_alice'), 'r.csv', 'csv', '[]')$$, 'GF100');
select t.refuse('un format inconnu', $$select public.importer_releve(t.id('org_alice'), 'r.xls', 'xls', '[{"date":"2026-11-03","libelle":"x","montant_cents":100}]')$$, 'GF100');

insert into t.memo (cle, v) select 'imp1', public.importer_releve(t.id('org_alice'), 'novembre.csv', 'csv', jsonb_build_array(
  jsonb_build_object('date', current_date - 5, 'libelle', 'VIR DURAND CAMILLE', 'montant_cents', 65000),
  jsonb_build_object('date', current_date - 4, 'libelle', 'VIR AMI', 'montant_cents', 5000),
  jsonb_build_object('date', current_date - 4, 'libelle', 'VIR AMI', 'montant_cents', 5000),
  jsonb_build_object('date', current_date - 3, 'libelle', 'REMBOURSEMENT SECU', 'montant_cents', 2500)))::text;
select t.vaut('quatre entrées importées', $$select (v::jsonb ->> 'importees') || '/' || (v::jsonb ->> 'doublons') from t.memo where cle = 'imp1'$$, '4/0');
select t.vaut('deux virements identiques le même jour restent deux lignes', $$select count(*) from public.releves_lignes where libelle = 'VIR AMI'$$, '2');

-- Le même relevé, ou un relevé qui le recouvre : rien en double.
insert into t.memo (cle, v) select 'imp2', public.importer_releve(t.id('org_alice'), 'novembre-bis.csv', 'csv', jsonb_build_array(
  jsonb_build_object('date', current_date - 5, 'libelle', 'vir durand camille', 'montant_cents', 65000),
  jsonb_build_object('date', current_date - 4, 'libelle', 'VIR AMI', 'montant_cents', 5000),
  jsonb_build_object('date', current_date - 4, 'libelle', 'VIR AMI', 'montant_cents', 5000),
  jsonb_build_object('date', current_date - 1, 'libelle', 'NOUVEAU', 'montant_cents', 1000)))::text;
select t.vaut('seule la nouvelle entrée est ajoutée', $$select (v::jsonb ->> 'importees') || '/' || (v::jsonb ->> 'doublons') from t.memo where cle = 'imp2'$$, '1/3');
select t.vaut('cinq entrées en tout', $$select count(*) from public.releves_lignes$$, '5');
select t.refuse('une ligne ne s''écrit pas directement', $$update public.releves_lignes set statut = 'rapproche'$$);
select t.refuse('ni ne se supprime', $$delete from public.releves_lignes$$);

-- Rapprochement : le paiement est créé, avec son écriture.
insert into t.ids select 'ligne_loyer', id from public.releves_lignes where libelle = 'VIR DURAND CAMILLE';
insert into t.ids select 'paiement', public.rapprocher_ligne(t.id('ligne_loyer'), t.id('bail_a'));
select t.vaut('l''entrée est rapprochée', $$select statut || '/' || (bail_id = t.id('bail_a')) from public.releves_lignes where id = t.id('ligne_loyer')$$, 'rapproche/true');
select t.vaut('le paiement existe avec la somme et la date du relevé', $$select montant_cents || '/' || (date_paiement = current_date - 5) || '/' || (ecriture_id is not null) from public.paiements where id = t.id('paiement')$$, '65000/true/true');
select t.vaut('le paiement garde la ligne du relevé pour preuve', $$select note like 'Relevé bancaire : VIR DURAND%' from public.paiements where id = t.id('paiement')$$, 'true');
select t.vaut('le loyer du mois est soldé', $$select count(*) from public.echeances_etat where bail_id = t.id('bail_a') and statut = 'paye'$$, '1');
select t.refuse('une entrée ne se rapproche pas deux fois', $$select public.rapprocher_ligne(t.id('ligne_loyer'), t.id('bail_a'))$$, 'GF100');

-- Doublon : un loyer déjà saisi à la main ne se rapproche pas une seconde fois sans confirmation.
select public.importer_releve(t.id('org_alice'), 'décembre.qif', 'qif', jsonb_build_array(
  jsonb_build_object('date', current_date - 2, 'libelle', 'VIR DURAND SAISI A LA MAIN', 'montant_cents', 12300),
  jsonb_build_object('date', current_date - 2, 'libelle', 'AUTRE LOYER MEME JOUR', 'montant_cents', 12300),
  jsonb_build_object('date', current_date - 2, 'libelle', 'AUTRE SOMME', 'montant_cents', 12301),
  jsonb_build_object('date', current_date - 8, 'libelle', 'TROP ANCIEN', 'montant_cents', 12300)));
select public.enregistrer_paiement(t.id('bail_a'), 12300, current_date - 1, 'virement', 'locataire', 'saisi à la main');
insert into t.ids select 'ligne_dbl', id from public.releves_lignes where libelle = 'VIR DURAND SAISI A LA MAIN';
insert into t.ids select 'ligne_dbl2', id from public.releves_lignes where libelle = 'AUTRE LOYER MEME JOUR';
insert into t.ids select 'ligne_autre', id from public.releves_lignes where libelle = 'AUTRE SOMME';
insert into t.ids select 'ligne_ancien', id from public.releves_lignes where libelle = 'TROP ANCIEN';
select t.refuse('un paiement identique saisi à la main : alerte de doublon', $$select public.rapprocher_ligne(t.id('ligne_dbl'), t.id('bail_a'))$$, 'GF100');
select t.vaut('l''entrée reste à traiter après l''alerte', $$select statut from public.releves_lignes where id = t.id('ligne_dbl')$$, 'a_traiter');
select public.rapprocher_ligne(t.id('ligne_autre'), t.id('bail_a'));
select t.vaut('une autre somme ne déclenche pas l''alerte', $$select statut from public.releves_lignes where id = t.id('ligne_autre')$$, 'rapproche');
select public.rapprocher_ligne(t.id('ligne_ancien'), t.id('bail_a'));
select t.vaut('au-delà de trois jours non plus', $$select statut from public.releves_lignes where id = t.id('ligne_ancien')$$, 'rapproche');
select public.rapprocher_ligne(t.id('ligne_dbl'), t.id('bail_a'), true);
select t.vaut('confirmée, l''entrée se rapproche', $$select statut from public.releves_lignes where id = t.id('ligne_dbl')$$, 'rapproche');
select t.refuse('le paiement saisi à la main attend toujours son relevé : l''autre entrée est signalée aussi', $$select public.rapprocher_ligne(t.id('ligne_dbl2'), t.id('bail_a'))$$, 'GF100');
select public.ignorer_ligne(t.id('ligne_dbl2'));

-- Ignorer, reprendre.
insert into t.ids select 'ligne_secu', id from public.releves_lignes where libelle = 'REMBOURSEMENT SECU';
select public.ignorer_ligne(t.id('ligne_secu'));
select t.vaut('une entrée sans rapport s''ignore', $$select statut from public.releves_lignes where id = t.id('ligne_secu')$$, 'ignore');
select t.refuse('ignorer deux fois', $$select public.ignorer_ligne(t.id('ligne_secu'))$$, 'GF100');
select t.refuse('rapprocher une entrée ignorée', $$select public.rapprocher_ligne(t.id('ligne_secu'), t.id('bail_a'))$$, 'GF100');
select public.reprendre_ligne(t.id('ligne_secu'));
select t.vaut('une entrée ignorée se reprend', $$select statut from public.releves_lignes where id = t.id('ligne_secu')$$, 'a_traiter');
select t.refuse('reprendre une entrée non ignorée', $$select public.reprendre_ligne(t.id('ligne_secu'))$$, 'GF100');

-- Annuler le paiement libère la ligne.
select public.annuler_paiement(t.id('paiement'), 'erreur de rapprochement');
select t.vaut('le paiement annulé libère l''entrée du relevé', $$select statut || '/' || (paiement_id is null) || '/' || (bail_id is null) from public.releves_lignes where id = t.id('ligne_loyer')$$, 'a_traiter/true/true');
select public.rapprocher_ligne(t.id('ligne_loyer'), t.id('bail_a'));
select t.vaut('et elle peut être rapprochée à nouveau', $$select statut from public.releves_lignes where id = t.id('ligne_loyer')$$, 'rapproche');
select t.vaut('les changements d''état sont tracés', $$select count(*) > 3 from public.journal_audit where entite = 'releves_lignes'$$, 'true');

-- Cloisonnement et rôles.
select t.connecter(t.id('bruno'));
select t.vaut('un autre compte ne voit ni relevés ni lignes', $$select (select count(*) from public.releves_lignes) + (select count(*) from public.releves_bancaires)$$, '0');
select t.refuse('ni n''importe chez Alice', $$select public.importer_releve(t.id('org_alice'), 'x.csv', 'csv', '[{"date":"2026-11-03","libelle":"x","montant_cents":100}]')$$, '42501');
select t.refuse('ni ne rapproche une ligne d''Alice', $$select public.rapprocher_ligne(t.id('ligne_secu'), t.id('bail_a'))$$, '42501');
select t.connecter(t.id('alice'));
select t.connecter(t.id('denis'));
select t.vaut('le lecteur voit les lignes', $$select count(*) from public.releves_lignes$$, '9');
select t.refuse('mais ne les rapproche pas', $$select public.rapprocher_ligne(t.id('ligne_secu'), t.id('bail_a'))$$, '42501');
select t.refuse('n''ignore pas', $$select public.ignorer_ligne(t.id('ligne_secu'))$$, '42501');
select t.refuse('n''importe pas', $$select public.importer_releve(t.id('org_alice'), 'x.csv', 'csv', '[{"date":"2026-11-03","libelle":"x","montant_cents":100}]')$$, '42501');
