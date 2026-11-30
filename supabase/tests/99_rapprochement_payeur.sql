-- Rapprochement : « Payé par » (locataire, CAF, MSA, autre) et versement mensuel de l'aide (données fictives).
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'T2 fictif') returning id)
insert into t.ids select 'bail', public.creer_location(t.id('org_alice'), l.id, '{"prenom":"Camille","nom":"Durand"}',
  jsonb_build_object('type', 'vide', 'date_debut', date_trunc('month', current_date)::date - 90, 'loyer_cents', 44000, 'charges_cents', 3000)) from l;

select public.importer_releve(t.id('org_alice'), 'releve.csv', 'csv', jsonb_build_array(
  jsonb_build_object('date', current_date - 20, 'libelle', 'VIR SEPA CAF DE L AUDE PRESTATIONS', 'montant_cents', 20950),
  jsonb_build_object('date', current_date - 19, 'libelle', 'VIR SEPA CAF REGULARISATION RELIQUAT', 'montant_cents', 7000),
  jsonb_build_object('date', current_date - 18, 'libelle', 'VIR MSA PRESTATIONS', 'montant_cents', 15000),
  jsonb_build_object('date', current_date - 17, 'libelle', 'VIR DURAND', 'montant_cents', 26050),
  jsonb_build_object('date', current_date - 16, 'libelle', 'VIR AMI', 'montant_cents', 1234),
  jsonb_build_object('date', current_date - 15, 'libelle', 'VIR CAF GROS RATTRAPAGE', 'montant_cents', 400000),
  jsonb_build_object('date', current_date - 14, 'libelle', 'VIR TIERS', 'montant_cents', 3333)));
insert into t.ids select 'l_caf', id from public.releves_lignes where libelle like '%AUDE%';
insert into t.ids select 'l_rattrapage', id from public.releves_lignes where libelle like '%RELIQUAT%';
insert into t.ids select 'l_msa', id from public.releves_lignes where libelle like '%MSA%';
insert into t.ids select 'l_loc', id from public.releves_lignes where libelle = 'VIR DURAND';
insert into t.ids select 'l_ami', id from public.releves_lignes where libelle = 'VIR AMI';
insert into t.ids select 'l_gros', id from public.releves_lignes where libelle like '%GROS%';
insert into t.ids select 'l_tiers', id from public.releves_lignes where libelle = 'VIR TIERS';

select t.refuse('un payeur inconnu', $$select public.rapprocher_ligne(t.id('l_ami'), t.id('bail'), false, 'banque')$$, 'GF100');
select t.vaut('l''entrée reste à traiter après ce refus', $$select statut from public.releves_lignes where id = t.id('l_ami')$$, 'a_traiter');

-- Par défaut : le locataire, comme avant ; l'aide ne bouge pas.
select public.rapprocher_ligne(t.id('l_loc'), t.id('bail'));
select t.vaut('par défaut le locataire paie', $$select p.payeur::text from public.paiements p join public.releves_lignes l on l.paiement_id = p.id where l.id = t.id('l_loc')$$, 'locataire');
select t.vaut('aucune aide prévue : elle ne change pas', $$select coalesce(aide_organisme, 'aucun') || '/' || aide_cents from public.baux where id = t.id('bail')$$, 'aucun/0');

-- Versement mensuel de la CAF : payeur CAF, aide prévue mise à jour comme une saisie manuelle.
select public.rapprocher_ligne(t.id('l_caf'), t.id('bail'), false, 'caf', true);
select t.vaut('payeur CAF, note datée de l''organisme',
  $$select p.payeur::text || '/' || (p.note like 'Relevé bancaire (CAF) : VIR SEPA CAF DE L AUDE%') from public.paiements p join public.releves_lignes l on l.paiement_id = p.id where l.id = t.id('l_caf')$$, 'caf/true');
select t.vaut('le versement mensuel devient l''aide prévue', $$select aide_organisme || '/' || aide_cents from public.baux where id = t.id('bail')$$, 'caf/20950');

-- Versement de rattrapage, plus récent que le précédent : case décochée, l'aide prévue reste celle du mois.
select public.rapprocher_ligne(t.id('l_rattrapage'), t.id('bail'), false, 'caf', false);
select t.vaut('le rattrapage est payé par la CAF', $$select p.payeur::text from public.paiements p join public.releves_lignes l on l.paiement_id = p.id where l.id = t.id('l_rattrapage')$$, 'caf');
select t.vaut('mais l''aide prévue n''a pas bougé', $$select aide_organisme || '/' || aide_cents from public.baux where id = t.id('bail')$$, 'caf/20950');

-- Un très gros versement ne devient jamais la prévision (borne de l'aide mensuelle), sans bloquer le rapprochement.
select public.rapprocher_ligne(t.id('l_gros'), t.id('bail'), false, 'caf', true);
select t.vaut('plus de 3 000 € : aide prévue inchangée, paiement enregistré',
  $$select b.aide_cents || '/' || (select statut from public.releves_lignes where id = t.id('l_gros')) from public.baux b where b.id = t.id('bail')$$, '20950/rapproche');

-- MSA : payeur CAF en base, organisme MSA retenu pour l'aide.
select public.rapprocher_ligne(t.id('l_msa'), t.id('bail'), false, 'msa', true);
select t.vaut('MSA : l''organisme et le montant de l''aide sont retenus', $$select aide_organisme || '/' || aide_cents from public.baux where id = t.id('bail')$$, 'msa/15000');
select t.vaut('la note le dit', $$select p.note like 'Relevé bancaire (MSA) :%' from public.paiements p join public.releves_lignes l on l.paiement_id = p.id where l.id = t.id('l_msa')$$, 'true');

-- Autre payeur : aucune incidence sur l'aide.
select public.rapprocher_ligne(t.id('l_tiers'), t.id('bail'), false, 'autre');
select t.vaut('autre payeur, aide inchangée',
  $$select p.payeur::text || '/' || (select aide_cents from public.baux where id = t.id('bail')) from public.paiements p join public.releves_lignes l on l.paiement_id = p.id where l.id = t.id('l_tiers')$$, 'autre/15000');

select t.vaut('tous les rapprochements ont créé leur paiement', $$select count(*) from public.paiements where bail_id = t.id('bail') and annule_le is null$$, '6');
select t.vaut('la balance comptable reste équilibrée', $$select sum(solde_cents) from public.soldes_comptes$$, '0');

-- Cloisonnement
select t.connecter(t.id('bruno'));
select t.refuse('un autre compte ne rapproche pas', $$select public.rapprocher_ligne(t.id('l_ami'), t.id('bail'), false, 'caf', true)$$, '42501');
