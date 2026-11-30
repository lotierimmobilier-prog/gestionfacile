-- Reprise de l'historique d'un bail en cours (migration 70) et solde unique d'une location (migration 71).
create function t.mois(p int) returns date language sql stable as $$ select (date_trunc('month', current_date) + make_interval(months => p))::date $$;
create function t.bail(p_org text, p_lot text, p_debut date, p_reprise jsonb default null) returns uuid language sql as $$
  select public.creer_location(t.id(p_org), t.id(p_lot), jsonb_build_object('nom', 'Locataire ' || p_lot),
    jsonb_build_object('type', 'vide', 'date_debut', p_debut, 'loyer_cents', 60000, 'charges_cents', 5000, 'jour_echeance', 1)
    || case when p_reprise is null then '{}'::jsonb else jsonb_build_object('reprise', p_reprise) end) $$;
-- Solde du compte 411 du locataire (son bail) : positif = il doit.
create function t.s411(p_bail text) returns bigint language sql stable as $$
  select coalesce(sum(l.debit_cents - l.credit_cents), 0)::bigint from public.ecriture_lignes l
    join public.comptes c on c.id = l.compte_id where c.numero = '411' and l.tiers_id = t.id(p_bail) $$;
create function t.n(p_sql text) returns bigint language plpgsql as $$ declare v bigint; begin execute p_sql into v; return v; end $$;
create table t.memo (cle text primary key, n bigint);
grant all on t.memo to authenticated, service_role;
grant execute on all functions in schema t to authenticated, service_role;

select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.connecter(t.id('chloe'));
insert into t.ids select 'org_chloe', public.creer_organisation('Agence Chloé', 'agence');
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
insert into public.organisation_membres (organisation_id, user_id, role) values
  (t.id('org_alice'), t.id('denis'), 'lecteur'), (t.id('org_chloe'), t.id('denis'), 'lecteur');

select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values
  (t.id('org_alice'), 'a'), (t.id('org_alice'), 'b'), (t.id('org_alice'), 'c'), (t.id('org_alice'), 'd'),
  (t.id('org_alice'), 'e'), (t.id('org_alice'), 'f'), (t.id('org_alice'), 'g') returning id, designation)
insert into t.ids select 'lot_' || designation, id from l;

-- Témoin : sans reprise, le comportement d'avant est intact (tout depuis l'entrée est en retard) ----------------------------
insert into t.ids select 'bail_b', t.bail('org_alice', 'lot_b', t.mois(-13));
select t.vaut('sans reprise : les 13 mois échus sont en retard (comportement inchangé)',
  $$select en_retard_cents >= 13 * 65000 from public.baux_soldes where bail_id = t.id('bail_b')$$, 'true');
select t.vaut('sans reprise : une relance est due', $$select public.relance_a_faire(t.id('bail_b')) is not null$$, 'true');
select t.vaut('sans reprise : aucune reprise enregistrée', $$select count(*) from public.reprises_historique where bail_id = t.id('bail_b')$$, '0');
select t.vaut('sans reprise : reprise_avant reste vide', $$select reprise_avant is null from public.baux where id = t.id('bail_b')$$, 'true');

-- Création avec reprise : à jour jusqu'à ce mois-ci, solde nul -----------------------------------------------------------------
insert into t.ids select 'bail_a', t.bail('org_alice', 'lot_a', t.mois(-13), jsonb_build_object('jusqu_au', t.mois(0), 'solde_cents', 0));
select t.vaut('aucun loyer antérieur à la reprise n''est généré',
  $$select count(*) from public.echeances where bail_id = t.id('bail_a') and periode_debut < t.mois(1)$$, '0');
select t.vaut('rien n''est en retard', $$select en_retard_cents from public.baux_soldes where bail_id = t.id('bail_a')$$, '0');
select t.vaut('le solde ne porte que ce qui est appelé après la reprise (loyer à venir éventuel)', $$select solde_cents = a_venir_cents from public.baux_soldes where bail_id = t.id('bail_a')$$, 'true');
select t.vaut('aucune relance n''est due', $$select public.relance_a_faire(t.id('bail_a')) is null$$, 'true');
select t.vaut('la liste des relances à faire ne contient pas ce bail', $$select count(*) from public.relances_a_faire where bail_id = t.id('bail_a')$$, '0');
select t.vaut('la reprise est tracée : 14 mois non appelés',
  $$select origine || '/' || nb_echeances || '/' || to_char(jusqu_au, 'YYYY-MM-DD') from public.reprises_historique where bail_id = t.id('bail_a')$$,
  'creation/14/' || to_char(t.mois(1) - 1, 'YYYY-MM-DD'));
select t.vaut('le bail porte la date de reprise', $$select reprise_avant = t.mois(1) from public.baux where id = t.id('bail_a')$$, 'true');
select t.vaut('le grand livre ne porte aucun loyer repris',
  $$select t.s411('bail_a') = coalesce((select sum(total_cents) from public.echeances where bail_id = t.id('bail_a')), 0)$$, 'true');
insert into t.memo select 'echeances_a', count(*) from public.echeances where bail_id = t.id('bail_a');
select t.lignes('régénération des échéances du compte', $$select public.generer_echeances(t.id('org_alice'))$$, 1);
select t.vaut('régénérer ne recrée aucun loyer repris',
  $$select count(*) = (select n from t.memo where cle = 'echeances_a') and not exists (select 1 from public.echeances where bail_id = t.id('bail_a') and periode_debut < t.mois(1)) from public.echeances where bail_id = t.id('bail_a')$$, 'true');
select t.role('service_role');
select t.vaut('l''alerte de retard ne concerne pas le bail repris',
  $$select count(*) from public.retards_a_annoncer() where bail_id = t.id('bail_a')$$, '0');
select t.vaut('mais elle concerne le bail témoin', $$select count(*) > 0 from public.retards_a_annoncer() where bail_id = t.id('bail_b')$$, 'true');
select t.connecter(t.id('alice'));

-- Validations de la création -------------------------------------------------------------------------------------------------
select t.refuse('mois de reprise dans le futur', $$select t.bail('org_alice', 'lot_c', t.mois(-13), jsonb_build_object('jusqu_au', t.mois(2)))$$, 'GF330');
select t.refuse('mois de reprise avant l''entrée', $$select t.bail('org_alice', 'lot_c', t.mois(-3), jsonb_build_object('jusqu_au', t.mois(-4)))$$, 'GF330');
select t.refuse('solde de reprise démesuré', $$select t.bail('org_alice', 'lot_c', t.mois(-3), jsonb_build_object('jusqu_au', t.mois(-1), 'solde_cents', 100000000))$$, 'GF331');
select t.vaut('un refus ne laisse aucun bail derrière lui', $$select count(*) from public.baux where lot_id = t.id('lot_c')$$, '0');

-- Solde de reprise dû : UNE ligne « Solde de reprise » imputée comme une échéance -------------------------------------------
insert into t.ids select 'bail_d', t.bail('org_alice', 'lot_d', t.mois(-13), jsonb_build_object('jusqu_au', t.mois(-1), 'solde_cents', 120000));
select t.vaut('une seule ligne de solde de reprise, datée du dernier jour réglé',
  $$select count(*) || '/' || max(total_cents) || '/' || to_char(max(date_echeance), 'YYYY-MM-DD') from public.echeances where bail_id = t.id('bail_d') and nature = 'reprise'$$,
  '1/120000/' || to_char(t.mois(0) - 1, 'YYYY-MM-DD'));
select t.vaut('elle est échue et entièrement due',
  $$select statut || '/' || reste_cents from public.echeances_etat where bail_id = t.id('bail_d') and nature = 'reprise'$$, 'en_retard/120000');
select t.vaut('le solde en retard la compte, avec le loyer du mois s''il est échu',
  $$select en_retard_cents = (select sum(reste_cents) from public.echeances_etat where bail_id = t.id('bail_d') and en_retard) and en_retard_cents >= 120000 from public.baux_soldes where bail_id = t.id('bail_d')$$, 'true');
select t.vaut('aucun loyer antérieur n''est appelé', $$select count(*) from public.echeances where bail_id = t.id('bail_d') and nature = 'loyer' and periode_debut < t.mois(0)$$, '0');
select t.vaut('écriture d''à-nouveau : une seule, au journal AN',
  $$select count(*) from public.ecritures e join public.journaux j on j.id = e.journal_id where e.origine_type = 'reprise' and j.code = 'AN' and e.origine_id = (select id from public.reprises_historique where bail_id = t.id('bail_d'))$$, '1');
select t.vaut('le compte 411 porte le solde de reprise et les loyers appelés',
  $$select t.s411('bail_d') = (select sum(total_cents) from public.echeances where bail_id = t.id('bail_d'))$$, 'true');
select t.vaut('un solde de reprise dû se relance comme toute dette échue (décision à valider)', $$select public.relance_a_faire(t.id('bail_d')) is not null$$, 'true');

-- Avance de reprise : traitée comme un trop-perçu, imputée sur les loyers suivants ----------------------------------------------
insert into t.ids select 'bail_e', t.bail('org_alice', 'lot_e', t.mois(-13), jsonb_build_object('jusqu_au', t.mois(-1), 'solde_cents', -50000));
select t.vaut('pas de ligne de solde pour une avance', $$select count(*) from public.echeances where bail_id = t.id('bail_e') and nature = 'reprise'$$, '0');
select t.vaut('l''avance est imputée sur le premier loyer non repris',
  $$select paye_cents || '/' || reste_cents from public.echeances_etat where bail_id = t.id('bail_e') order by periode_debut limit 1$$, '50000/15000');
select t.vaut('le solde tient compte de l''avance',
  $$select solde_cents = (select sum(total_cents) from public.echeances where bail_id = t.id('bail_e')) - 50000 from public.baux_soldes where bail_id = t.id('bail_e')$$, 'true');
select t.vaut('la part de l''avance venue de la reprise est publiée à part', $$select credit_reprise_cents from public.baux_soldes where bail_id = t.id('bail_e')$$, '50000');
select t.vaut('le grand livre aussi (411 crédité de l''avance)',
  $$select t.s411('bail_e') = (select sum(total_cents) from public.echeances where bail_id = t.id('bail_e')) - 50000$$, 'true');

-- Déclaration sur une location déjà saisie ----------------------------------------------------------------------------------------
insert into t.ids select 'bail_c', t.bail('org_alice', 'lot_c', t.mois(-13));
insert into t.ids select 'bail_f', t.bail('org_alice', 'lot_f', t.mois(-3));
select public.enregistrer_paiement(t.id('bail_c'), 65000, t.mois(-13), 'virement', 'locataire', null);
insert into t.memo select 'n_c', count(*) from public.echeances where bail_id = t.id('bail_c');
insert into t.memo select 's411_c', t.s411('bail_c');
select t.vaut('récapitulatif : 13 loyers, 8 450 €, dont 650 € déjà encaissés',
  $$select (public.apercu_reprise(t.id('bail_c'), t.mois(-1)) ->> 'nb_echeances') || '/' || (public.apercu_reprise(t.id('bail_c'), t.mois(-1)) ->> 'total_cents') || '/' || (public.apercu_reprise(t.id('bail_c'), t.mois(-1)) ->> 'dont_encaisse_cents')$$,
  '13/845000/65000');
select t.vaut('le récapitulatif ne modifie rien', $$select count(*) from public.echeances where bail_id = t.id('bail_c')$$, (select n::text from t.memo where cle = 'n_c'));
select t.refuse('déclarer dans le futur', $$select public.declarer_loyers_repris(t.id('bail_c'), t.mois(1), 0)$$, 'GF330');
select t.refuse('déclarer avant l''entrée', $$select public.declarer_loyers_repris(t.id('bail_c'), t.mois(-14), 0)$$, 'GF330');
select t.refuse('solde démesuré', $$select public.declarer_loyers_repris(t.id('bail_c'), t.mois(-1), 100000000)$$, 'GF331');
select t.refuse('une date vide', $$select public.declarer_loyers_repris(t.id('bail_c'), null, 0)$$, 'GF330');
select t.connecter(t.id('denis'));
select t.vaut('un lecteur voit le récapitulatif', $$select (public.apercu_reprise(t.id('bail_c'), t.mois(-1)) ->> 'nb_echeances')$$, '13');
select t.refuse('un lecteur ne déclare pas', $$select public.declarer_loyers_repris(t.id('bail_c'), t.mois(-1), 0)$$, '42501');
select t.connecter(t.id('alice'));
insert into t.ids select 'reprise_c', public.declarer_loyers_repris(t.id('bail_c'), t.mois(-1), 0);
select t.vaut('plus aucun loyer antérieur dans les échéances', $$select count(*) from public.echeances where bail_id = t.id('bail_c') and periode_debut < t.mois(0)$$, '0');
select t.vaut('les 13 loyers sont archivés', $$select count(*) from public.echeances_reprises where reprise_id = t.id('reprise_c') and restauree_le is null$$, '13');
select t.vaut('leurs écritures sont contrepassées, pas supprimées',
  $$select count(*) from public.ecritures c join public.ecritures o on o.id = c.contrepasse_de where o.origine_type = 'echeance'
      and o.origine_id in (select echeance_id from public.echeances_reprises where reprise_id = t.id('reprise_c'))$$, '13');
select t.vaut('le compte 411 ne porte plus les loyers repris', $$select t.s411('bail_c') = (select n from t.memo where cle = 's411_c') - 845000$$, 'true');
select t.vaut('la reprise résume ce qui a été marqué',
  $$select nb_echeances || '/' || loyers_cents || '/' || encaisse_cents || '/' || origine from public.reprises_historique where id = t.id('reprise_c')$$, '13/845000/65000/declaration');
select t.vaut('le bail porte la date de reprise', $$select reprise_avant = t.mois(0) from public.baux where id = t.id('bail_c')$$, 'true');
select t.vaut('l''encaissement déjà saisi reste, imputé sur le loyer suivant',
  $$select paye_cents from public.echeances_etat where bail_id = t.id('bail_c') order by periode_debut limit 1$$, '65000');
select t.vaut('plus de relance pour ce bail', $$select public.relance_a_faire(t.id('bail_c')) is null$$, 'true');
select t.refuse('une seconde reprise active est refusée', $$select public.declarer_loyers_repris(t.id('bail_c'), t.mois(-2), 0)$$, 'GF332');
select t.lignes('régénération des échéances du compte', $$select public.generer_echeances(t.id('org_alice'))$$, 1);
select t.vaut('régénérer ne recrée pas les loyers repris', $$select count(*) from public.echeances where bail_id = t.id('bail_c') and periode_debut < t.mois(0)$$, '0');
select t.role('service_role');
select t.vaut('la déclaration est tracée au journal d''audit',
  $$select count(*) from public.journal_audit where entite = 'reprises_historique' and entite_id = t.id('reprise_c') and action = 'creation'$$, '1');
select t.vaut('la date de reprise du bail aussi', $$select count(*) from public.journal_audit where entite = 'baux' and entite_id = t.id('bail_c') and action = 'modification'$$, '1');
select t.connecter(t.id('alice'));

-- Annulation : tout revient comme avant, avec de nouvelles écritures -------------------------------------------------------------------------
select t.connecter(t.id('bruno'));
select t.refuse('un autre compte n''annule pas la reprise', $$select public.annuler_reprise(t.id('reprise_c'), 'test')$$, '42501');
select t.connecter(t.id('alice'));
select public.annuler_reprise(t.id('reprise_c'), 'Déclaré par erreur');
select t.vaut('les 13 loyers sont revenus, avec les mêmes identifiants',
  $$select count(*) from public.echeances e join public.echeances_reprises a on a.echeance_id = e.id where a.reprise_id = t.id('reprise_c')$$, '13');
select t.vaut('le nombre d''échéances est celui d''avant', $$select count(*) = (select n from t.memo where cle = 'n_c') from public.echeances where bail_id = t.id('bail_c')$$, 'true');
select t.vaut('le compte 411 est celui d''avant', $$select t.s411('bail_c') = (select n from t.memo where cle = 's411_c')$$, 'true');
select t.vaut('le bail n''a plus de date de reprise', $$select reprise_avant is null from public.baux where id = t.id('bail_c')$$, 'true');
select t.vaut('l''annulation est datée et motivée',
  $$select (annulee_le is not null) || '/' || annulation_motif from public.reprises_historique where id = t.id('reprise_c')$$, 'true/Déclaré par erreur');
select t.vaut('l''encaissement redevient imputé sur le premier mois',
  $$select paye_cents from public.echeances_etat where bail_id = t.id('bail_c') order by periode_debut limit 1$$, '65000');
select t.refuse('on n''annule pas deux fois', $$select public.annuler_reprise(t.id('reprise_c'), null)$$, 'GF335');
select t.vaut('après annulation, une nouvelle déclaration est possible (solde dû 300 €)',
  $$select (public.declarer_loyers_repris(t.id('bail_c'), t.mois(-1), 30000)) is not null$$, 'true');
select t.vaut('la nouvelle reprise est seule active', $$select count(*) from public.reprises_historique where bail_id = t.id('bail_c') and annulee_le is null$$, '1');
select t.vaut('son solde de reprise dû (300 €) est soldé par l''encaissement déjà saisi, imputé en premier',
  $$select statut || '/' || paye_cents from public.echeances_etat where bail_id = t.id('bail_c') and nature = 'reprise'$$, 'paye/30000');

-- Annuler une reprise dont le solde a déjà été payé en partie : refusé -----------------------------------------------------------------------
select public.enregistrer_paiement(t.id('bail_d'), 30000, t.mois(-1), 'virement', 'locataire', null);
select t.vaut('le paiement s''impute d''abord sur le solde de reprise',
  $$select statut || '/' || paye_cents from public.echeances_etat where bail_id = t.id('bail_d') and nature = 'reprise'$$, 'partiel/30000');
select t.refuse('annuler une reprise dont le solde est entamé',
  $$select public.annuler_reprise((select id from public.reprises_historique where bail_id = t.id('bail_d') and annulee_le is null), null)$$, 'GF337');
select public.annuler_paiement((select id from public.paiements where bail_id = t.id('bail_d')), 'test');
select public.annuler_reprise((select id from public.reprises_historique where bail_id = t.id('bail_d') and annulee_le is null), 'test');
select t.vaut('la ligne « Solde de reprise » a disparu', $$select count(*) from public.echeances where bail_id = t.id('bail_d') and nature = 'reprise'$$, '0');
select t.vaut('les loyers jamais générés le sont maintenant (création annulée)',
  $$select count(*) >= 13 from public.echeances where bail_id = t.id('bail_d') and periode_debut < t.mois(0)$$, 'true');
select t.vaut('le compte 411 suit les échéances rétablies (paiement annulé compris)', $$select t.s411('bail_d') = (select sum(total_cents) from public.echeances where bail_id = t.id('bail_d'))$$, 'true');

-- Un seul calcul du solde : en retard (échu) et à venir (appelé, non échu) ---------------------------------------------------------------------
insert into t.ids select 'bail_g', public.creer_location(t.id('org_alice'), t.id('lot_g'), jsonb_build_object('nom', 'Futur'),
  jsonb_build_object('type', 'vide', 'date_debut', current_date + 10, 'loyer_cents', 60000, 'charges_cents', 5000));
select t.vaut('un bail qui commence dans 10 jours : rien en retard, un loyer à venir',
  $$select en_retard_cents || '/' || (a_venir_cents > 0) from public.baux_soldes where bail_id = t.id('bail_g')$$, '0/true');
select t.vaut('la liste ne mélange plus : le solde comptable inclut le loyer à venir, l''en retard non',
  $$select solde_cents = a_venir_cents and en_retard_cents = 0 from public.baux_soldes where bail_id = t.id('bail_g')$$, 'true');
select t.vaut('la fonction par bail donne les mêmes montants que la vue',
  $$select (select en_retard_cents || '/' || a_venir_cents || '/' || avance_cents || '/' || solde_cents from public.solde_location(t.id('bail_b')))
        = (select en_retard_cents || '/' || a_venir_cents || '/' || avance_cents || '/' || solde_cents from public.baux_soldes where bail_id = t.id('bail_b'))$$, 'true');
select t.vaut('en retard + à venir = tout ce qui reste dû sur les échéances, pour chaque location du compte',
  $$select count(*) from public.baux_soldes s where s.en_retard_cents + s.a_venir_cents
      <> coalesce((select sum(e.reste_cents) from public.echeances_etat e where e.bail_id = s.bail_id and e.statut <> 'paye'), 0)$$, '0');
select t.vaut('les loyers repris ne figurent dans aucun total : le bail repris n''a rien à venir ni en retard hors loyers non repris',
  $$select repris_cents = 0 and repris_jusqu_au is not null from public.baux_soldes where bail_id = t.id('bail_a')$$, 'true');
select t.vaut('la déclaration sur un bail déjà saisi publie son total repris',
  $$select repris_cents from public.baux_soldes where bail_id = t.id('bail_c')$$, '845000');

-- Cloisonnement entre comptes ---------------------------------------------------------------------------------------------------------------------
select t.connecter(t.id('bruno'));
select t.vaut('un autre compte ne voit aucune reprise', $$select count(*) from public.reprises_historique$$, '0');
select t.vaut('ni les loyers archivés', $$select count(*) from public.echeances_reprises$$, '0');
select t.vaut('ni les soldes des locations d''Alice', $$select count(*) from public.baux_soldes where organisation_id = t.id('org_alice')$$, '0');
select t.vaut('ni par la fonction de solde', $$select count(*) from public.solde_location(t.id('bail_a'))$$, '0');
select t.refuse('ne lit pas le récapitulatif d''Alice', $$select public.apercu_reprise(t.id('bail_c'), t.mois(-1))$$, '42501');
select t.refuse('ne déclare pas de reprise chez Alice', $$select public.declarer_loyers_repris(t.id('bail_f'), t.mois(-1), 0)$$, '42501');
select t.refuse('ne crée pas de bail avec reprise chez Alice', $$select t.bail('org_alice', 'lot_a', t.mois(-3), jsonb_build_object('jusqu_au', t.mois(-1)))$$, '42501');
select t.refuse('n''écrit pas dans la table des reprises', $$update public.reprises_historique set solde_cents = 0$$);
select t.refuse('n''insère pas de reprise', $$insert into public.reprises_historique (organisation_id, bail_id, origine, jusqu_au, avant) values (t.id('org_bruno'), t.id('bail_a'), 'declaration', current_date, current_date + 1)$$);
select t.connecter(t.id('alice'));
select t.vaut('Alice voit ses reprises (actives ou annulées : a, c×2, d, e)', $$select count(*) from public.reprises_historique$$, '5');
select t.refuse('Alice n''écrit pas non plus directement dans les reprises', $$update public.reprises_historique set solde_cents = 0$$);

-- Offre Pro Agence : bail sous mandat, comptes mandants et compte rendu de gestion ----------------------------------------------------------------
select t.connecter(t.id('chloe'));
insert into t.ids select 'prop', public.creer_proprietaire(t.id('org_chloe'), '{"civilite":"M.","prenom":"Paul","nom":"Dupont","email":"paul@exemple.test"}');
insert into t.ids select 'mandat', public.creer_mandat(t.id('prop'), current_date - 600, 7.00, 20.00);
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_chloe'), 'm1'), (t.id('org_chloe'), 'm2') returning id, designation)
insert into t.ids select 'lot_' || designation, id from l;
select public.rattacher_lot(t.id('lot_m1'), t.id('mandat')), public.rattacher_lot(t.id('lot_m2'), t.id('mandat'));
-- m1 : créé avec reprise ; m2 : saisi sans, puis déclaré.
insert into t.ids select 'bail_m1', t.bail('org_chloe', 'lot_m1', t.mois(-13), jsonb_build_object('jusqu_au', t.mois(0), 'solde_cents', 0));
insert into t.ids select 'bail_m2', t.bail('org_chloe', 'lot_m2', t.mois(-13));
select t.vaut('mandat : le compte du propriétaire est crédité des loyers m2 (13 mois échus au moins)',
  $$select -solde_cents >= 13 * 65000 from public.soldes_tiers where tiers_type = 'proprietaire' and tiers_id = t.id('mandat')$$, 'true');
insert into t.memo select 's404', -solde_cents from public.soldes_tiers where tiers_type = 'proprietaire' and tiers_id = t.id('mandat');
insert into t.ids select 'reprise_m2', public.declarer_loyers_repris(t.id('bail_m2'), t.mois(-1), 0);
select t.vaut('mandat : les 13 loyers repris ne sont plus dus au propriétaire',
  $$select -solde_cents = (select n from t.memo where cle = 's404') - 13 * 65000 from public.soldes_tiers where tiers_type = 'proprietaire' and tiers_id = t.id('mandat')$$, 'true');
select t.vaut('mandat : aucune dette de loyer ancienne sur m2', $$select en_retard_cents from public.baux_soldes where bail_id = t.id('bail_m2')$$, (select (case when current_date > t.mois(0) then 65000 else 0 end)::text));
select t.vaut('CRG : rien d''encaissé ni d''honoraires sur les loyers repris',
  $$select (public.simuler_crg(t.id('mandat'), current_date - 600, current_date) ->> 'encaisse_cents') || '/' || (public.simuler_crg(t.id('mandat'), current_date - 600, current_date) ->> 'honoraires_ht_cents')$$, '0/0');
select public.enregistrer_paiement(t.id('bail_m2'), 65000, current_date, 'virement', 'locataire', null);
select t.vaut('CRG : seul l''encaissement réel compte (650 €, honoraires 7 % = 45,50 €)',
  $$select (public.simuler_crg(t.id('mandat'), current_date - 600, current_date) ->> 'encaisse_cents') || '/' || (public.simuler_crg(t.id('mandat'), current_date - 600, current_date) ->> 'honoraires_ht_cents')$$, '65000/4550');
select t.lignes('mandat : suppression d''un bail créé avec reprise', $$select public.supprimer_bail(t.id('bail_m1'))$$, 1);
select t.vaut('mandat : plus rien au compte 411 de ce bail', $$select t.s411('bail_m1')$$, '0');
select t.connecter(t.id('alice'));

-- Période comptable clôturée : on ne rouvre jamais le passé ------------------------------------------------------------------------------------
select t.vaut('avant la clôture : la reprise de bail_c est annulable (non testée ici), on la garde',
  $$select count(*) from public.reprises_historique where bail_id = t.id('bail_c') and annulee_le is null$$, '1');
insert into t.ids select 'periode', id from public.periodes where organisation_id = t.id('org_alice') and current_date between debut and fin;
select public.cloturer_periode(t.id('periode'));
select t.refuse('annuler une reprise quand la période est clôturée',
  $$select public.annuler_reprise((select id from public.reprises_historique where bail_id = t.id('bail_c') and annulee_le is null), null)$$, 'GF336');
select t.refuse('déclarer une reprise quand la période est clôturée', $$select public.declarer_loyers_repris(t.id('bail_f'), t.mois(-1), 0)$$, 'GF334');
select t.vaut('la reprise de bail_c est toujours en place', $$select count(*) from public.reprises_historique where bail_id = t.id('bail_c') and annulee_le is null$$, '1');
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'h') returning id)
insert into t.ids select 'lot_h', id from l;
select t.refuse('créer un bail avec un solde de reprise dans une période clôturée',
  $$select t.bail('org_alice', 'lot_h', t.mois(-3), jsonb_build_object('jusqu_au', t.mois(-1), 'solde_cents', 5000))$$, 'GF334');
