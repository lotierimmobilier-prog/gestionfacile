-- Lot 6 — départ du locataire (décompte, restitution du dépôt de garantie) et espace locataire en ligne.
create function t.mois(p int) returns date language sql stable as $$ select (date_trunc('month', current_date) + make_interval(months => p))::date $$;
create table t.memo (cle text primary key, v text);
grant all on t.memo to anon, authenticated;
grant execute on all functions in schema t to anon, authenticated;

select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');

select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation, adresse) values (t.id('org_alice'), 'A', '1 rue A'), (t.id('org_alice'), 'B', '2 rue B'), (t.id('org_alice'), 'C', '3 rue C') returning id, designation)
insert into t.ids select 'lot_' || lower(designation), id from l;
-- Bail A : 600 € + 50 €, dépôt 600 € reçu, deux mois appelés, un seul payé.
insert into t.ids select 'bail_a', public.creer_location(t.id('org_alice'), t.id('lot_a'), '{"prenom":"Léa","nom":"Martin"}',
  jsonb_build_object('type', 'vide', 'date_debut', t.mois(-2), 'loyer_cents', 60000, 'charges_cents', 5000, 'depot_garantie_cents', 60000));
select public.enregistrer_depot_garantie(t.id('bail_a'), 60000, t.mois(-2), 'virement');
select public.enregistrer_paiement(t.id('bail_a'), 65000, t.mois(-2), 'virement', 'locataire', null);

-- Ouverture du départ : sortie à la fin du mois dernier ---------------------------------
insert into t.ids select 'depart_a', public.ouvrir_depart(t.id('bail_a'), (t.mois(0) - 1), false);
select t.vaut('le bail est arrêté à la date de sortie', $$select date_fin = (t.mois(0) - 1) from public.baux where id = t.id('bail_a')$$, 'true');
select t.vaut('état des lieux non conforme : deux mois pour restituer',
  $$select date_limite = ((t.mois(0) - 1) + interval '2 months')::date from public.departs where id = t.id('depart_a')$$, 'true');
select t.refuse('un seul départ par bail', $$select public.ouvrir_depart(t.id('bail_a'), (t.mois(0) - 1), true)$$, 'GF080');

-- Décompte : dépôt 600 − impayé 650 (le second mois) − retenues ---------------------------
select t.vaut('avant retenues : dépôt 600 €, impayés 650 €, rien à restituer, 50 € restent dus',
  $$select (d ->> 'depot_cents') || '/' || (d ->> 'impayes_cents') || '/' || (d ->> 'restitution_cents') || '/' || (d ->> 'reste_du_cents') from public.simuler_decompte(t.id('depart_a')) d$$,
  '60000/65000/0/5000');
select public.enregistrer_paiement(t.id('bail_a'), 50000, current_date, 'virement', 'locataire', null);
select t.lignes('retenues pour dégradations', $$select public.enregistrer_retenues(t.id('depart_a'),
  '[{"libelle":"Remplacement d''une vitre","montant_cents":12000},{"libelle":"Nettoyage","montant_cents":8000}]')$$, 1);
select t.vaut('dépôt 600 − impayé 150 − retenues 200 = 250 € à restituer',
  $$select (d ->> 'impayes_cents') || '/' || (d ->> 'retenues_cents') || '/' || (d ->> 'restitution_cents') || '/' || (d ->> 'reste_du_cents') from public.simuler_decompte(t.id('depart_a')) d$$,
  '15000/20000/25000/0');
select t.refuse('retenue sans libellé', $$select public.enregistrer_retenues(t.id('depart_a'), '[{"libelle":"","montant_cents":100}]')$$, 'GF080');
select t.refuse('retenue négative', $$select public.enregistrer_retenues(t.id('depart_a'), '[{"libelle":"X","montant_cents":-5}]')$$, 'GF080');
select t.refuse('restitution datée dans le futur', $$select public.cloturer_depart(t.id('depart_a'), current_date + 1)$$, 'GF080');

select t.lignes('clôture : le dépôt est soldé', $$select public.cloturer_depart(t.id('depart_a'), current_date)$$, 1);
select t.vaut('le départ est clôturé avec le montant restitué', $$select statut || '/' || restitution_cents from public.departs where id = t.id('depart_a')$$, 'cloture/25000');
select t.vaut('le compte des dépôts de garantie est à zéro', $$select solde_cents from public.soldes_comptes where numero = '165'$$, '0');
select t.vaut('l''impayé est soldé par compensation avec le dépôt', $$select solde_cents from public.baux_soldes where bail_id = t.id('bail_a')$$, '0');
select t.vaut('la banque : dépôt 600 + loyers 1 150 − restitution 250',
  $$select solde_cents from public.soldes_comptes where numero = '512'$$, (60000 + 115000 - 25000)::text);
select t.vaut('les retenues pour dégradations sont un produit', $$select -solde_cents from public.soldes_comptes where numero = '758'$$, '20000');
select t.vaut('la balance est équilibrée', $$select sum(solde_cents) from public.soldes_comptes$$, '0');
select t.refuse('clôturer deux fois', $$select public.cloturer_depart(t.id('depart_a'), current_date)$$, 'GF080');
select t.refuse('modifier les retenues après clôture', $$select public.enregistrer_retenues(t.id('depart_a'), '[]')$$, 'GF080');

-- État des lieux conforme : un mois ; retard de restitution : majoration de 10 % du loyer par mois commencé --------
insert into t.ids select 'bail_b', public.creer_location(t.id('org_alice'), t.id('lot_b'), '{"nom":"Petit"}',
  jsonb_build_object('type', 'vide', 'date_debut', current_date - 200, 'loyer_cents', 50000, 'depot_garantie_cents', 50000));
select public.enregistrer_depot_garantie(t.id('bail_b'), 50000, current_date - 200, 'virement');
select public.enregistrer_paiement(t.id('bail_b'), (select solde_cents::int from public.baux_soldes where bail_id = t.id('bail_b')), current_date, 'virement', 'locataire', null);
insert into t.ids select 'depart_b', public.ouvrir_depart(t.id('bail_b'), current_date - 75, true);
select t.vaut('état des lieux conforme : un mois pour restituer',
  $$select date_limite = ((current_date - 75) + interval '1 month')::date from public.departs where id = t.id('depart_b')$$, 'true');
select t.vaut('restitution en retard de plus d''un mois : deux mois commencés, majoration de 2 × 50 €',
  $$select (d ->> 'mois_retard') || '/' || (d ->> 'majoration_cents') from public.simuler_decompte(t.id('depart_b')) d$$, '2/10000');
select t.vaut('le trop-payé de loyer après la sortie est rendu avec le dépôt',
  $$select (d ->> 'avance_cents')::int > 0 and (d ->> 'restitution_cents')::int = 50000 + (d ->> 'avance_cents')::int + 10000 from public.simuler_decompte(t.id('depart_b')) d$$, 'true');

-- Liste des départs en cours ------------------------------------------------------------
select t.vaut('un départ en cours, un clôturé', $$select string_agg(statut, ',' order by statut) from public.departs$$, 'cloture,ouvert');

-- Espace locataire : accès par lien secret -------------------------------------------------
insert into t.ids select 'bail_c', public.creer_location(t.id('org_alice'), t.id('lot_c'), '{"prenom":"Tom","nom":"Roux"}',
  jsonb_build_object('type', 'vide', 'date_debut', t.mois(-1), 'loyer_cents', 70000));
select public.enregistrer_paiement(t.id('bail_c'), 70000, t.mois(-1), 'virement', 'locataire', null);
insert into t.memo select 'jeton', public.creer_acces_locataire(t.id('bail_c'));
select t.vaut('le lien est long et imprévisible', $$select length(v) >= 48 from t.memo where cle = 'jeton'$$, 'true');
select t.vaut('seule son empreinte est gardée en base', $$select count(*) from public.acces_locataires_visibles where bail_id = t.id('bail_c')$$, '1');
select t.refuse('la table des accès ne se lit pas', $$select * from public.acces_locataires$$);

select t.role('anon');
select t.vaut('avec le lien, le locataire voit son logement, son loyer et ses échéances',
  $$select (e -> 'logement' ->> 'adresse') || '/' || (e ->> 'locataire') || '/' || (jsonb_array_length(e -> 'echeances') >= 2) || '/' || (e -> 'echeances' -> -1 ->> 'statut')
      from public.espace_locataire((select v from t.memo where cle = 'jeton')) e$$, '3 rue C/Tom Roux/true/paye');
select t.vaut('il n''y voit pas les autres locations du bailleur',
  $$select count(*) from jsonb_array_elements(public.espace_locataire((select v from t.memo where cle = 'jeton')) -> 'echeances') x where (x ->> 'total_cents')::int <> 70000$$, '0');
select t.vaut('un lien inconnu ne donne rien', $$select public.espace_locataire('00000000000000000000000000000000000000000000000000000000') is null$$, 'true');
select t.vaut('un lien tronqué non plus', $$select public.espace_locataire(left((select v from t.memo where cle = 'jeton'), 20)) is null$$, 'true');
select t.refuse('sans lien, aucune table n''est lisible', $$select count(*) from public.echeances$$);

select t.connecter(t.id('alice'));
select t.lignes('révocation du lien', $$select public.revoquer_acces_locataire(t.id('bail_c'))$$, 1);
select t.role('anon');
select t.vaut('le lien révoqué ne donne plus rien', $$select public.espace_locataire((select v from t.memo where cle = 'jeton')) is null$$, 'true');

-- Nouvelle adresse du locataire parti ---------------------------------------------------------
select t.connecter(t.id('alice'));
select t.refuse('un code postal incomplet', $$select public.enregistrer_adresse_depart(t.id('depart_a'), '5 rue Neuve', '6900', 'Lyon')$$, 'GF080');
select public.enregistrer_adresse_depart(t.id('depart_a'), ' 5 rue Neuve ', '69002', 'Lyon');
select t.vaut('la nouvelle adresse est gardée, même après la clôture', $$select statut || ' ' || nouvelle_adresse || ' ' || nouveau_code_postal from public.departs where id = t.id('depart_a')$$, 'cloture 5 rue Neuve 69002');
select public.enregistrer_adresse_depart(t.id('depart_a'), '', '', '');
select t.vaut('elle s''efface en la vidant', $$select nouvelle_adresse is null from public.departs where id = t.id('depart_a')$$, 'true');

-- Cloisonnement, rôles, offre -----------------------------------------------------------------
select t.connecter(t.id('bruno'));
select t.vaut('un autre compte ne voit ni départs ni accès', $$select (select count(*) from public.departs) + (select count(*) from public.acces_locataires_visibles)$$, '0');
select t.refuse('ni n''ouvre un départ chez Alice', $$select public.ouvrir_depart(t.id('bail_c'), current_date, true)$$, '42501');
select t.refuse('ni ne change l''adresse d''un locataire d''Alice', $$select public.enregistrer_adresse_depart(t.id('depart_a'), 'x', '69001', 'Lyon')$$, '42501');
select t.refuse('ni ne crée un accès à un bail d''Alice', $$select public.creer_acces_locataire(t.id('bail_c'))$$, '42501');
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_bruno'), 'Z') returning id)
insert into t.ids select 'bail_z', public.creer_location(t.id('org_bruno'), l.id, '{"nom":"Zed"}', jsonb_build_object('type', 'vide', 'date_debut', current_date, 'loyer_cents', 100)) from l;
select t.refuse('l''espace locataire fait partie des offres payantes', $$select public.creer_acces_locataire(t.id('bail_z'))$$, 'GF004');
select t.connecter(t.id('denis'));
select t.vaut('le lecteur consulte les départs', $$select count(*) from public.departs$$, '2');
select t.refuse('mais n''en clôture pas', $$select public.cloturer_depart(t.id('depart_b'), current_date)$$, '42501');
select t.refuse('ni ne change la nouvelle adresse', $$select public.enregistrer_adresse_depart(t.id('depart_b'), 'x', '69001', 'Lyon')$$, '42501');
