-- Corrections du lot A (migrations 62 et 63) : montants à la française, trop-perçu conservé puis imputé, versement mensuel de l'aide,
-- envoi groupé du 25 (mois déjà payé, quittance d'une période au prorata). Données fictives.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
select t.connecter(t.id('alice'));

-- Montants à la française, quelle que soit la langue de la base (fonction interne : lue avec le rôle du serveur)
select t.role('postgres');
select t.vaut('zéro', $$select private.euros_fr(0)$$, '0,00 €');
select t.vaut('des centimes seuls', $$select private.euros_fr(5)$$, '0,05 €');
select t.vaut('un montant rond', $$select private.euros_fr(45000)$$, '450,00 €');
select t.vaut('un millier', $$select private.euros_fr(120050)$$, '1 200,50 €');
select t.vaut('un million', $$select private.euros_fr(123456789)$$, '1 234 567,89 €');
select t.vaut('un montant négatif', $$select private.euros_fr(-2500)$$, '−25,00 €');
select t.connecter(t.id('alice'));

-- Message de dépôt trop élevé : « 450,00 € », jamais « 450.00 € »
insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'Lot dépôt');
select t.refuse('dépôt trop élevé en location vide : montant à la française', $$select public.creer_location(t.id('org_alice'), (select id from public.lots where designation = 'Lot dépôt'), '{"nom":"Martin"}',
  jsonb_build_object('type', 'vide', 'date_debut', current_date, 'loyer_cents', 45000, 'depot_garantie_cents', 90000))$$, '(450,00 €)');
select t.refuse('dépôt trop élevé en meublé : le plafond est de deux mois', $$select public.creer_location(t.id('org_alice'), (select id from public.lots where designation = 'Lot dépôt'), '{"nom":"Martin"}',
  jsonb_build_object('type', 'meuble', 'date_debut', current_date, 'loyer_cents', 45000, 'depot_garantie_cents', 100000))$$, '(900,00 €)');
insert into t.ids select 'bail_depot', public.creer_location(t.id('org_alice'), (select id from public.lots where designation = 'Lot dépôt'), '{"nom":"Martin"}',
  jsonb_build_object('type', 'vide', 'date_debut', current_date, 'loyer_cents', 120000, 'depot_garantie_cents', 120000));
select t.refuse('versement de dépôt au-delà du prévu : montant à la française', $$select public.enregistrer_depot_garantie(t.id('bail_depot'), 130000, current_date, 'virement')$$, '(1 200,00 €)');

-- Trop-perçu : conservé comme avance, puis imputé tout seul sur l'échéance suivante dès qu'elle existe
insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'Lot avance');
insert into t.ids select 'bail_avance', public.creer_location(t.id('org_alice'), (select id from public.lots where designation = 'Lot avance'), '{"nom":"Bernard"}',
  jsonb_build_object('type', 'vide', 'date_debut', date_trunc('month', current_date)::date - 31, 'loyer_cents', 47000));
select t.role('postgres');
delete from public.echeances where bail_id = t.id('bail_avance') and periode_debut > date_trunc('month', current_date)::date;
select t.connecter(t.id('alice'));
select t.vaut('deux mois appelés : 940 €', $$select sum(total_cents) from public.echeances where bail_id = t.id('bail_avance')$$, '94000');
select public.enregistrer_paiement(t.id('bail_avance'), 100000, current_date, 'especes', 'locataire', 'Espèces');
select t.vaut('les deux mois passent en payé', $$select string_agg(statut, '/') from public.echeances_etat where bail_id = t.id('bail_avance')$$, 'paye/paye');
select t.vaut('le trop-perçu reste visible : solde créditeur de 60 €', $$select solde_cents from public.baux_soldes where bail_id = t.id('bail_avance')$$, '-6000');
select t.vaut('le total reçu compte tout ce qui est encaissé', $$select recu_cents from public.baux_soldes where bail_id = t.id('bail_avance')$$, '100000');
select t.role('postgres');
select private.generer_echeances_bail(t.id('bail_avance'), (date_trunc('month', current_date) + interval '1 month')::date);
select t.connecter(t.id('alice'));
select t.vaut('l''échéance suivante naît avec l''avance déjà imputée', $$select paye_cents from public.echeances_etat where bail_id = t.id('bail_avance') and periode_debut = (date_trunc('month', current_date) + interval '1 month')::date$$, '6000');
select t.vaut('et le solde est celui d''un mois partiellement payé', $$select solde_cents from public.baux_soldes where bail_id = t.id('bail_avance')$$, '41000');

-- Versement mensuel de l'aide : seul un versement marqué comme tel met l'aide prévue à jour
insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'Lot aide');
insert into t.ids select 'bail_aide', public.creer_location(t.id('org_alice'), (select id from public.lots where designation = 'Lot aide'), '{"nom":"Petit"}',
  jsonb_build_object('type', 'vide', 'date_debut', date_trunc('month', current_date)::date - 60, 'loyer_cents', 47000));
select t.vaut('aucune aide au départ', $$select aide_cents from public.baux where id = t.id('bail_aide')$$, '0');
select public.enregistrer_paiement(t.id('bail_aide'), 20950, current_date - 5, 'virement', 'caf', 'Versement CAF', false);
select t.vaut('un versement de rattrapage décoché ne change pas l''aide prévue', $$select aide_cents from public.baux where id = t.id('bail_aide')$$, '0');
select t.vaut('mais il est bien encaissé, et marqué à part', $$select montant_cents || '/' || aide_mensuelle from public.paiements where bail_id = t.id('bail_aide')$$, '20950/false');
select public.enregistrer_paiement(t.id('bail_aide'), 20950, current_date - 3, 'virement', 'caf', 'Versement CAF', true);
select t.vaut('un versement mensuel coché devient la prévision', $$select aide_organisme || '/' || aide_cents from public.baux where id = t.id('bail_aide')$$, 'caf/20950');
select public.enregistrer_paiement(t.id('bail_aide'), 21000, current_date - 2, 'virement', 'caf', 'Versement CAF');
select t.vaut('sans précision, un payeur CAF garde le comportement d''origine', $$select aide_cents from public.baux where id = t.id('bail_aide')$$, '21000');
select public.enregistrer_paiement(t.id('bail_aide'), 26050, current_date - 1, 'virement', 'locataire', 'Locataire', true);
select t.vaut('le locataire ne change jamais l''aide, même coché', $$select aide_cents from public.baux where id = t.id('bail_aide')$$, '21000');
select t.vaut('seuls les versements de l''aide sont marqués mensuels', $$select count(*) from public.paiements where bail_id = t.id('bail_aide') and aide_mensuelle$$, '2');

-- Envoi groupé du 25 : bail entré le 29 novembre 2030 (première période au prorata), réglé en avance
insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'Lot prorata');
insert into t.ids select 'bail_prorata', public.creer_location(t.id('org_alice'), (select id from public.lots where designation = 'Lot prorata'), '{"nom":"Robert","email":"robert@exemple.test"}',
  jsonb_build_object('type', 'vide', 'date_debut', date '2030-11-29', 'loyer_cents', 60000, 'charges_cents', 3000));
select public.regler_envoi_groupe(t.id('org_alice'), true);
select t.role('postgres');
update public.reglages_envois set actif_depuis = date '2030-01-01' where organisation_id = t.id('org_alice');
select private.generer_echeances_bail(t.id('bail_prorata'), date '2030-12-31');
select t.vaut('la première période (29 et 30 novembre) est au prorata', $$select periode_debut || '/' || total_cents from public.echeances where bail_id = t.id('bail_prorata') order by periode_debut limit 1$$, '2030-11-29/4200');
insert into public.paiements (organisation_id, bail_id, date_paiement, montant_cents, mode, payeur) values (t.id('org_alice'), t.id('bail_prorata'), current_date, 14200, 'virement', 'locataire');
select t.role('service_role');
select t.vaut('le 26 : décembre est partiellement payé, le bail est servi', $$select count(*) from public.envois_groupes_a_faire(date '2030-11-26') where bail_id = t.id('bail_prorata')$$, '1');
select t.vaut('la quittance du mois écoulé est celle de la période au prorata', $$select (echeance_courante = (select id from public.echeances where bail_id = t.id('bail_prorata') and periode_debut = date '2030-11-29'))::text
  from public.envois_groupes_a_faire(date '2030-11-26') where bail_id = t.id('bail_prorata')$$, 'true');
select t.role('postgres');
insert into public.paiements (organisation_id, bail_id, date_paiement, montant_cents, mode, payeur) values (t.id('org_alice'), t.id('bail_prorata'), current_date, 53000, 'virement', 'locataire');
select t.role('service_role');
select t.vaut('décembre entièrement payé : le bail n''est plus appelé', $$select count(*) from public.envois_groupes_a_faire(date '2030-11-26') where bail_id = t.id('bail_prorata')$$, '0');
