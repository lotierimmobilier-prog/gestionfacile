-- Lot 5 — indices, révision du loyer, dépenses, régularisation des charges.
create table t.memo (cle text primary key, n bigint);
grant all on t.memo to authenticated;
create function t.loc(p_lot text, p_type text, p_debut date, p_loyer int, p_charges int) returns uuid language sql as $$
  select public.creer_location(t.id('org_alice'), t.id(p_lot), jsonb_build_object('prenom', 'Léa', 'nom', 'Martin'),
    jsonb_build_object('type', p_type, 'date_debut', p_debut, 'loyer_cents', p_loyer, 'charges_cents', p_charges)) $$;
grant execute on all functions in schema t to authenticated;

-- Indices de recette : T3, 144,51 puis 145,77 (cas du cahier des charges), publiés avant la date de révision.
select t.role('postgres');
delete from public.indices;
insert into public.indices (code, zone, annee, trimestre, valeur, publie_le, source) values
  ('IRL', 'metropole', 2001, 3, 144.51, current_date - 400, 'recette'),
  ('IRL', 'metropole', 2002, 3, 145.77, current_date - 40,  'recette'),
  ('IRL', 'metropole', 2002, 1, 150.00, current_date - 200, 'recette');

select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');

select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values
  (t.id('org_alice'), 'A'), (t.id('org_alice'), 'B passoire'), (t.id('org_alice'), 'C récent'), (t.id('org_alice'), 'D mobilité'), (t.id('org_alice'), 'E forfait'), (t.id('org_alice'), 'F ancien')
  returning id, designation)
insert into t.ids select 'lot_' || lower(left(designation, 1)), id from l;
update public.lots set dpe_classe = 'G' where id = t.id('lot_b');
update public.lots set dpe_classe = 'D' where id = t.id('lot_a');

-- Révision : IRL 144,51 → 145,77 sur 507 € → 511,42 € (cas du cahier des charges) -----
insert into t.ids select 'bail_a', t.loc('lot_a', 'vide', current_date - 380, 50700, 5000);
select t.vaut('la révision est attendue un an après l''entrée',
  $$select prochaine_revision = (date_debut + interval '1 year')::date from public.baux where id = t.id('bail_a')$$, 'true');
select t.vaut('le trimestre de référence est repris du dernier indice publié à l''entrée',
  $$select irl_trimestre from public.baux where id = t.id('bail_a')$$, '3');
select t.vaut('simulation avec le 3e trimestre : 511,42 €',
  $$select (s ->> 'possible') || '/' || (s ->> 'nouveau_loyer_cents') || '/' || (s ->> 'indice_ancien') || '/' || (s ->> 'indice_nouveau')
      from public.simuler_revision(t.id('bail_a'), 3) s$$, 'true/51142/144.51/145.77');
select t.vaut('simuler ne change rien', $$select loyer_cents from public.baux where id = t.id('bail_a')$$, '50700');
insert into t.memo select 'echeances_a', count(*) from public.echeances where bail_id = t.id('bail_a');
insert into t.ids select 'rev_a', public.appliquer_revision(t.id('bail_a'), 3);
select t.vaut('le loyer du bail passe à 511,42 €', $$select loyer_cents from public.baux where id = t.id('bail_a')$$, '51142');
select t.vaut('la révision n''est pas rétroactive : les loyers déjà échus gardent l''ancien montant',
  $$select count(*) from public.echeances where bail_id = t.id('bail_a') and periode_debut <= current_date and loyer_cents not in (50700, round(50700 * (extract(day from periode_fin) - extract(day from periode_debut) + 1) / extract(day from (date_trunc('month', periode_debut) + interval '1 month - 1 day'))))$$, '0');
select t.vaut('les loyers à venir prennent le nouveau montant',
  $$select coalesce(bool_and(loyer_cents = 51142), true) from public.echeances where bail_id = t.id('bail_a') and periode_debut > current_date$$, 'true');
select t.vaut('aucune échéance perdue ni doublée', $$select count(*) = (select n from t.memo where cle = 'echeances_a') from public.echeances where bail_id = t.id('bail_a')$$, 'true');
select t.vaut('la prochaine révision est reportée d''un an',
  $$select prochaine_revision = (date_debut + interval '2 years')::date from public.baux where id = t.id('bail_a')$$, 'true');
select t.vaut('le trimestre de référence est mémorisé', $$select irl_trimestre from public.baux where id = t.id('bail_a')$$, '3');
select t.vaut('une seule révision par an', $$select public.simuler_revision(t.id('bail_a'), null) ->> 'code'$$, 'trop_tot');
select t.refuse('appliquer une seconde fois', $$select public.appliquer_revision(t.id('bail_a'), null)$$, 'GF030');
select t.vaut('la balance comptable reste équilibrée', $$select sum(solde_cents) from public.soldes_comptes$$, '0');

-- Annulation d'une révision
select t.lignes('annulation de la révision', $$select public.annuler_revision(t.id('rev_a'))$$, 1);
select t.vaut('le loyer revient à 507 € et la révision redevient possible',
  $$select b.loyer_cents || '/' || (public.simuler_revision(b.id, null) ->> 'possible') from public.baux b where b.id = t.id('bail_a')$$, '50700/true');
select t.refuse('annuler deux fois', $$select public.annuler_revision(t.id('rev_a'))$$, 'GF030');

-- Gel des loyers : même cas avec un DPE G → refusé (cas du cahier des charges) -------------
insert into t.ids select 'bail_b', t.loc('lot_b', 'vide', current_date - 380, 50700, 0);
select t.vaut('logement classé G : la simulation annonce le gel', $$select public.simuler_revision(t.id('bail_b'), 3) ->> 'code'$$, 'gel_dpe');
select t.refuse('et l''application est refusée', $$select public.appliquer_revision(t.id('bail_b'), 3)$$, 'GF030');
select t.vaut('le loyer n''a pas bougé', $$select loyer_cents from public.baux where id = t.id('bail_b')$$, '50700');

-- Autres refus
insert into t.ids select 'bail_c', t.loc('lot_c', 'vide', current_date - 30, 60000, 0);
select t.vaut('bail de moins d''un an : trop tôt', $$select public.simuler_revision(t.id('bail_c'), 3) ->> 'code'$$, 'trop_tot');
insert into t.ids select 'bail_d', t.loc('lot_d', 'mobilite', current_date - 380, 60000, 0);
select t.vaut('bail mobilité : loyer non révisable', $$select public.simuler_revision(t.id('bail_d'), 3) ->> 'code'$$, 'type_bail');
insert into t.ids select 'bail_f', t.loc('lot_f', 'vide', current_date - 750, 60000, 0);
select t.vaut('bail ancien, trimestre de référence inconnu : la simulation le demande',
  $$select public.simuler_revision(t.id('bail_f'), null) ->> 'code'$$, 'trimestre_manquant');
select t.vaut('une année non demandée est perdue : seule la dernière variation s''applique',
  $$select (s ->> 'nouveau_loyer_cents') || '/' || ((s ->> 'date_revision')::date = current_date - 750 + interval '2 years') from public.simuler_revision(t.id('bail_f'), 3) s$$,
  round(60000 * 145.77 / 144.51)::text || '/true');
select t.vaut('DPE non renseigné : la révision reste possible, la réponse est franche',
  $$select public.simuler_revision(t.id('bail_f'), 3) ->> 'possible'$$, 'true');
select t.vaut('indice du trimestre non publié', $$select public.simuler_revision(t.id('bail_a'), 2) ->> 'code'$$, 'indice_manquant');
select t.vaut('indice de l''année précédente manquant', $$select public.simuler_revision(t.id('bail_a'), 1) ->> 'code'$$, 'indice_manquant');
select t.vaut('liste des révisions à faire : les baux arrivés à leur date, hors bail mobilité',
  $$select count(*) from public.revisions_a_faire$$, '3');
select t.refuse('un utilisateur n''enregistre pas d''indice', $$insert into public.indices (code, zone, annee, trimestre, valeur, publie_le) values ('IRL', 'metropole', 2003, 3, 999, current_date)$$);
select t.vaut('les indices sont lisibles par tous les comptes', $$select count(*) from public.indices$$, '3');

-- Dépenses ---------------------------------------------------------------------------------
insert into t.ids select 'dep1', public.enregistrer_depense(t.id('org_alice'), t.id('lot_a'), current_date - 100, 'Entretien de la chaudière', 'Chauffage Dupont', 18000, 'entretien_recuperable');
insert into t.ids select 'dep2', public.enregistrer_depense(t.id('org_alice'), t.id('lot_a'), current_date - 90, 'Taxe d''enlèvement des ordures ménagères', null, 32000, 'teom');
insert into t.ids select 'dep3', public.enregistrer_depense(t.id('org_alice'), t.id('lot_a'), current_date - 80, 'Assurance propriétaire', 'Assureur', 21000, 'assurance');
insert into t.ids select 'dep4', public.enregistrer_depense(t.id('org_alice'), null, current_date - 70, 'Frais de dossier', null, 5000, 'non_deductible');
select t.vaut('une dépense récupérable est reconnue par sa catégorie',
  $$select string_agg(recuperable::text, ',' order by date_paiement) from public.depenses$$, 'true,true,false,false');
select t.vaut('chaque dépense sort de la banque', $$select -solde_cents from public.soldes_comptes where numero = '512'$$, '76000');
select t.vaut('l''assurance va au compte des primes d''assurance', $$select solde_cents from public.soldes_comptes where numero = '616'$$, '21000');
select t.refuse('dépense d''un montant nul', $$select public.enregistrer_depense(t.id('org_alice'), null, current_date, 'Rien', null, 0, 'travaux')$$, 'GF031');
select t.refuse('dépense sur le logement d''un autre compte', $$select public.enregistrer_depense(t.id('org_bruno'), t.id('lot_a'), current_date, 'X', null, 100, 'travaux')$$);
select t.lignes('annulation d''une dépense', $$select public.annuler_depense(t.id('dep4'))$$, 1);
select t.vaut('elle reste visible, annulée, et la banque est corrigée',
  $$select (select annulee_le is not null from public.depenses where id = t.id('dep4')) || '/' || (select -solde_cents from public.soldes_comptes where numero = '512')$$, 'true/71000');
select t.refuse('supprimer une dépense depuis le navigateur', $$delete from public.depenses where id = t.id('dep1')$$);

-- Régularisation des charges : 500 € de charges contre 600 € de provisions → 100 € à rendre -----
select t.vaut('simulation : charges réelles 500 €, provisions appelées, solde',
  $$select (s ->> 'charges_reelles_cents') || '/' || ((s ->> 'provisions_cents')::int > 0) || '/' || ((s ->> 'solde_cents')::int = 50000 - (s ->> 'provisions_cents')::int)
      from public.simuler_regularisation(t.id('bail_a'), current_date - 380, current_date) s$$, '50000/true/true');
-- Pour retrouver exactement le cas du cahier des charges : une période où 12 provisions de 50 € ont été appelées.
insert into t.ids select 'reg_debut', gen_random_uuid() where false;
select t.vaut('12 mois entiers de provisions font 600 €',
  $$select sum(charges_cents) from (select charges_cents from public.echeances where bail_id = t.id('bail_a') and charges_cents = 5000 order by periode_debut limit 12) x$$, '60000');
insert into t.memo select 'recu_avant', coalesce(sum(montant_cents), 0) from public.paiements where bail_id = t.id('bail_a') and annule_le is null;
insert into t.memo
  select 'debut_j', (select min(periode_debut) from (select periode_debut from public.echeances where bail_id = t.id('bail_a') and charges_cents = 5000 order by periode_debut limit 12) x) - current_date;
insert into t.memo
  select 'fin_j', (select max(periode_fin) from (select periode_debut, periode_fin from public.echeances where bail_id = t.id('bail_a') and charges_cents = 5000 order by periode_debut limit 12) x) - current_date;
select t.vaut('500 € de charges contre 600 € de provisions : 100 € de trop-perçu',
  $$select s ->> 'solde_cents' from public.simuler_regularisation(t.id('bail_a'),
      current_date + (select n from t.memo where cle = 'debut_j')::int, current_date + (select n from t.memo where cle = 'fin_j')::int) s$$, '-10000');
insert into t.ids select 'reg_a', public.appliquer_regularisation(t.id('bail_a'),
  current_date + (select n from t.memo where cle = 'debut_j')::int, current_date + (select n from t.memo where cle = 'fin_j')::int);
select t.vaut('le trop-perçu est crédité au locataire, sans mouvement de banque',
  $$select (select sum(montant_cents) from public.paiements where bail_id = t.id('bail_a') and origine = 'regularisation')
        || '/' || (select -solde_cents from public.soldes_comptes where numero = '512')$$, '10000/71000');
select t.vaut('il vient en déduction de ce que le locataire doit',
  $$select recu_cents - (select n from t.memo where cle = 'recu_avant') from public.baux_soldes where bail_id = t.id('bail_a')$$, '10000');
select t.refuse('régulariser deux fois la même période', $$select public.appliquer_regularisation(t.id('bail_a'),
  current_date + (select n from t.memo where cle = 'debut_j')::int, current_date + (select n from t.memo where cle = 'fin_j')::int)$$, 'GF031');
select t.lignes('annulation de la régularisation', $$select public.annuler_regularisation(t.id('reg_a'))$$, 1);
select t.vaut('le crédit est retiré', $$select coalesce(sum(montant_cents), 0) from public.paiements where bail_id = t.id('bail_a') and origine = 'regularisation' and annule_le is null$$, '0');

-- Charges supérieures aux provisions : un complément est appelé
insert into t.ids select 'dep5', public.enregistrer_depense(t.id('org_alice'), t.id('lot_a'), current_date - 60, 'Eau froide', null, 30000, 'consommations_communes');
insert into t.ids select 'reg_b', public.appliquer_regularisation(t.id('bail_a'),
  current_date + (select n from t.memo where cle = 'debut_j')::int, current_date + (select n from t.memo where cle = 'fin_j')::int);
select t.vaut('800 € de charges contre 600 € de provisions : 200 € de complément appelés',
  $$select charges_cents || '/' || loyer_cents || '/' || nature from public.echeances where bail_id = t.id('bail_a') and nature = 'regularisation'$$, '20000/0/regularisation');
select t.vaut('la balance comptable reste équilibrée', $$select sum(solde_cents) from public.soldes_comptes$$, '0');

insert into t.ids select 'bail_e', public.creer_location(t.id('org_alice'), t.id('lot_e'), '{"nom":"Petit"}',
  jsonb_build_object('type', 'meuble', 'date_debut', current_date - 380, 'loyer_cents', 40000, 'charges_cents', 3000, 'mode_charges', 'forfait'));
select t.refuse('forfait de charges : pas de régularisation', $$select public.appliquer_regularisation(t.id('bail_e'), current_date - 365, current_date)$$, 'GF031');
select t.refuse('période à l''envers', $$select public.simuler_regularisation(t.id('bail_a'), current_date, current_date - 10)$$, 'GF031');

-- Cloisonnement et rôles -----------------------------------------------------------------------
select t.connecter(t.id('bruno'));
select t.vaut('Bruno ne voit ni dépenses, ni révisions, ni régularisations d''Alice',
  $$select (select count(*) from public.depenses) + (select count(*) from public.revisions) + (select count(*) from public.regularisations) + (select count(*) from public.revisions_a_faire)$$, '0');
select t.refuse('ni ne révise un de ses loyers', $$select public.appliquer_revision(t.id('bail_a'), 3)$$, '42501');
select t.refuse('ni ne simule', $$select public.simuler_revision(t.id('bail_a'), 3)$$, '42501');
select t.refuse('ni n''annule une de ses dépenses', $$select public.annuler_depense(t.id('dep1'))$$, '42501');
select t.refuse('ni ne régularise ses charges', $$select public.appliquer_regularisation(t.id('bail_a'), current_date - 30, current_date)$$, '42501');
select t.connecter(t.id('denis'));
select t.vaut('le lecteur consulte les dépenses et peut simuler', $$select (select count(*) from public.depenses) > 0 and (public.simuler_revision(t.id('bail_a'), 3) ->> 'possible')::boolean$$, 'true');
select t.refuse('mais ne révise pas', $$select public.appliquer_revision(t.id('bail_a'), 3)$$, '42501');
select t.refuse('ni n''enregistre de dépense', $$select public.enregistrer_depense(t.id('org_alice'), null, current_date, 'X', null, 100, 'travaux')$$, '42501');
