-- Compte agence : une dépense n'est jamais répartie entre propriétaires différents (migration 72). Données fictives.
-- Les dépenses « Tous » existantes sont signalées « à réaffecter », jamais réécrites ni réparties ; la réaffectation est tracée et réversible.
create function t.loc(p_lot text, p_debut date, p_loyer int) returns uuid language sql as $$
  select public.creer_location(t.id('org_chloe'), t.id(p_lot), jsonb_build_object('nom', 'Locataire ' || p_lot),
    jsonb_build_object('type', 'vide', 'date_debut', p_debut, 'loyer_cents', p_loyer, 'charges_cents', 0, 'depot_garantie_cents', p_loyer)) $$;
-- Dépenses réparties par logement : « désignation=montant », triées.
create function t.par_lot() returns text language sql as $$
  select string_agg(coalesce(l.designation, 'sans logement') || '=' || s, ' ' order by l.designation nulls last)
    from (select r.lot_id, sum(r.montant_cents) as s from public.depenses_reparties(t.id('org_chloe'), make_date(extract(year from current_date)::int, 1, 1), make_date(extract(year from current_date)::int, 12, 31)) r group by r.lot_id) x
    left join public.lots l on l.id = x.lot_id $$;
create function t.an() returns int language sql stable as $$ select extract(year from current_date)::int $$;
create function t.lots_du_bilan(p_mandat uuid) returns text language sql as $$
  select string_agg((x ->> 'designation') || ':' || (x ->> 'loyers_cents') || ':' || coalesce((select sum(v.value::bigint) from jsonb_each_text(x -> 'depenses') v), 0), ' ' order by x ->> 'designation')
    from jsonb_array_elements(public.bilan_annuel_agence(t.id('org_chloe'), t.an(), p_mandat) -> 'lots') x $$;
grant execute on function t.lots_du_bilan(uuid) to authenticated;
grant execute on all functions in schema t to authenticated;

select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'agence');
select t.connecter(t.id('chloe'));
insert into t.ids select 'org_chloe', public.creer_organisation('Agence Chloé', 'agence');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_chloe'), t.id('denis'), 'lecteur');
select t.connecter(t.id('chloe'));

-- Deux propriétaires, trois mandats (M3 n'a aucun logement), quatre logements : A1 et A2 (M1), B1 (M2), H hors mandat.
insert into t.ids select 'p1', public.creer_proprietaire(t.id('org_chloe'), '{"prenom":"Paul","nom":"Dupont"}');
insert into t.ids select 'p2', public.creer_proprietaire(t.id('org_chloe'), '{"prenom":"Marie","nom":"Martin"}');
insert into t.ids select 'm1', public.creer_mandat(t.id('p1'), current_date - 400, 7.00, 20.00);
insert into t.ids select 'm2', public.creer_mandat(t.id('p2'), current_date - 400, 5.00, 20.00);
insert into t.ids select 'm3', public.creer_mandat(t.id('p1'), current_date - 400, 6.00, 20.00);
with i as (insert into public.immeubles (organisation_id, nom) values (t.id('org_chloe'), 'Résidence Un'), (t.id('org_chloe'), 'Résidence Deux') returning id, nom)
insert into t.ids select case nom when 'Résidence Un' then 'i1' else 'i2' end, id from i;
with l as (insert into public.lots (organisation_id, designation, prix_achat_cents, immeuble_id) values
  (t.id('org_chloe'), 'A1', 10000000, t.id('i1')), (t.id('org_chloe'), 'A2', 30000000, t.id('i1')),
  (t.id('org_chloe'), 'B1', 5000000, t.id('i2')), (t.id('org_chloe'), 'H', 5000000, t.id('i2')) returning id, designation)
insert into t.ids select lower(designation), id from l;
select public.rattacher_lot(t.id('a1'), t.id('m1')), public.rattacher_lot(t.id('a2'), t.id('m1')), public.rattacher_lot(t.id('b1'), t.id('m2'));

-- « Tous » refusé par la base, quelle que soit l'entrée ---------------------------------------------------------
select t.refuse('« Tous » refusé en compte agence (ancienne fonction)',
  $$select public.enregistrer_depense(t.id('org_chloe'), null, current_date, 'Taxe', null, 80000, 'taxe_fonciere')$$, 'GF350');
select t.refuse('« Tous » refusé en compte agence (nouvelle fonction)',
  $$select public.enregistrer_depense_rattachee(t.id('org_chloe'), 'tous', null, current_date, 'Taxe', null, 80000, 'taxe_fonciere')$$, 'GF350');
select t.vaut('aucune dépense n''a été écrite par ces refus', $$select count(*) from public.depenses$$, '0');
select t.refuse('un mandat d''un autre compte', $$select public.enregistrer_depense_rattachee(t.id('org_chloe'), 'mandat', gen_random_uuid(), current_date, 'X', null, 100, 'travaux')$$, 'GF351');
select t.refuse('un rattachement inconnu', $$select public.enregistrer_depense_rattachee(t.id('org_chloe'), 'autre', null, current_date, 'X', null, 100, 'travaux')$$, 'GF351');
select t.refuse('l''immeuble de deux propriétaires (B1 sous mandat, H hors mandat)',
  $$select public.enregistrer_depense_rattachee(t.id('org_chloe'), 'immeuble', t.id('i2'), current_date, 'Toiture', null, 90000, 'travaux')$$, 'GF351');
select t.refuse('un montant nul', $$select public.enregistrer_depense_rattachee(t.id('org_chloe'), 'mandat', t.id('m1'), current_date, 'X', null, 0, 'travaux')$$, 'GF031');
select t.refuse('une date future', $$select public.enregistrer_depense_rattachee(t.id('org_chloe'), 'mandat', t.id('m1'), current_date + 1, 'X', null, 100, 'travaux')$$, 'GF031');

-- Les rattachements admis ------------------------------------------------------------------------------------------
insert into t.ids select 'd_a1', public.enregistrer_depense(t.id('org_chloe'), t.id('a1'), current_date, 'Serrure', null, 15000, 'travaux');
insert into t.ids select 'd_m1', public.enregistrer_depense_rattachee(t.id('org_chloe'), 'mandat', t.id('m1'), current_date, 'Taxe foncière', null, 80000, 'taxe_fonciere');
insert into t.ids select 'd_m2', public.enregistrer_depense_rattachee(t.id('org_chloe'), 'mandat', t.id('m2'), current_date, 'Assurance', null, 30000, 'assurance');
insert into t.ids select 'd_i1', public.enregistrer_depense_rattachee(t.id('org_chloe'), 'immeuble', t.id('i1'), current_date, 'Ravalement', null, 10001, 'travaux');
insert into t.ids select 'd_m3', public.enregistrer_depense_rattachee(t.id('org_chloe'), 'mandat', t.id('m3'), current_date, 'Honoraires d''huissier', null, 7000, 'autre_deductible');
insert into t.ids select 'd_frais', public.enregistrer_depense_rattachee(t.id('org_chloe'), 'agence', null, current_date, 'Abonnement logiciel', null, 5000, 'gestion');
select t.vaut('la dépense du mandat M1 est répartie sur ses seuls logements (prix 1/4, 3/4), celle de M2 sur B1, celle de l''immeuble sur A1 et A2, M3 reste sans logement',
  $$select t.par_lot()$$, 'A1=37501 A2=67500 B1=30000 sans logement=7000');
select t.vaut('rien n''est jamais compté sur H, hors mandat', $$select count(*) from public.depenses_reparties(t.id('org_chloe'), current_date - 1, current_date) r join public.lots l on l.id = r.lot_id where l.designation = 'H'$$, '0');
select t.vaut('les frais de l''agence ne sont rattachés à aucun logement', $$select count(*) from public.depenses_reparties(t.id('org_chloe'), current_date - 1, current_date) r where r.montant_cents = 5000$$, '0');
select t.vaut('la somme des parts reçues par les logements de M1 est exactement ses dépenses', $$select sum(r.montant_cents) from public.depenses_reparties(t.id('org_chloe'), current_date - 1, current_date) r join public.lots l on l.id = r.lot_id where l.mandat_id = t.id('m1')$$, '105001');
select t.vaut('l''écriture d''une dépense de mandat est sur les fonds du propriétaire (404 débit)',
  $$select count(*) from public.ecriture_lignes el join public.comptes c on c.id = el.compte_id join public.depenses d on d.ecriture_id = el.ecriture_id
     where c.numero = '404' and el.debit_cents = 80000 and d.id = t.id('d_m1')$$, '1');
select t.vaut('l''écriture des frais de l''agence est sur la banque de l''agence (512), pas sur les fonds mandants',
  $$select count(*) from public.ecriture_lignes el join public.comptes c on c.id = el.compte_id join public.depenses d on d.ecriture_id = el.ecriture_id
     where c.numero = '512' and el.credit_cents = 5000 and d.id = t.id('d_frais')$$, '1');

-- Les comptes hors agence ne changent pas, et n'ont pas accès aux rattachements d'agence --------------------------
select t.connecter(t.id('alice'));
select t.refuse('un particulier n''a pas de frais d''agence', $$select public.enregistrer_depense_rattachee(t.id('org_alice'), 'agence', null, current_date, 'X', null, 100, 'travaux')$$, 'GF352');
select t.refuse('ni de rattachement à un mandat', $$select public.enregistrer_depense_rattachee(t.id('org_alice'), 'mandat', t.id('m1'), current_date, 'X', null, 100, 'travaux')$$, 'GF351');
select t.refuse('ni à un immeuble', $$select public.enregistrer_depense_rattachee(t.id('org_alice'), 'immeuble', t.id('i1'), current_date, 'X', null, 100, 'travaux')$$, 'GF351');
select t.vaut('« Tous » reste admis hors agence', $$select (public.enregistrer_depense(t.id('org_alice'), null, current_date, 'Taxe foncière', null, 80000, 'taxe_fonciere') is not null)::text$$, 'true');
select t.refuse('la vue globale est réservée aux comptes agence', $$select public.rapport_agence(t.id('org_alice'), t.an())$$, 'GF355');
select t.vaut('hors agence, bilan_annuel_agence rend le bilan complet, sans rubrique d''agence', $$select (public.bilan_annuel_agence(t.id('org_alice'), t.an()) ? 'frais_agence')::text$$, 'false');

-- Compte rendu de gestion : les dépenses du propriétaire, et celles-là seulement --------------------------------------
select t.connecter(t.id('chloe'));
select t.vaut('CRG de M1 : dépense du logement + du mandat + de l''immeuble (105 001), ni M2, ni frais d''agence',
  $$select s ->> 'depenses_cents' from public.simuler_crg(t.id('m1'), current_date - 30, current_date) s$$, '105001');
select t.vaut('le détail nomme l''ensemble du mandat et l''immeuble',
  $$select string_agg(x ->> 'lot', ',' order by x ->> 'lot') from public.simuler_crg(t.id('m1'), current_date - 30, current_date) s, jsonb_array_elements(s -> 'depenses') x$$, 'A1,Ensemble du mandat,Résidence Un');
select t.vaut('CRG de M2 : 300 € seulement', $$select s ->> 'depenses_cents' from public.simuler_crg(t.id('m2'), current_date - 30, current_date) s$$, '30000');
select t.vaut('CRG de M3, sans logement : sa dépense de mandat est imputée', $$select s ->> 'depenses_cents' from public.simuler_crg(t.id('m3'), current_date - 30, current_date) s$$, '7000');

-- Rapport par mandant -------------------------------------------------------------------------------------------------
insert into t.ids select 'bail_a1', t.loc('a1', current_date - 40, 50000);
insert into t.ids select 'bail_b1', t.loc('b1', current_date - 40, 70000);
select public.enregistrer_paiement(t.id('bail_a1'), 50000, current_date, 'virement', 'locataire', null);
select public.enregistrer_paiement(t.id('bail_b1'), 70000, current_date, 'virement', 'locataire', null);
select t.vaut('bilan de M1 : A1 et A2 seulement, avec leurs loyers et leurs dépenses', $$select t.lots_du_bilan(t.id('m1'))$$, 'A1:50000:37501 A2:0:67500');
select t.vaut('bilan de M2 : B1 seulement', $$select t.lots_du_bilan(t.id('m2'))$$, 'B1:70000:30000');
select t.vaut('bilan de M3 : aucun logement, sa dépense reste « sans logement » mais est bien à lui',
  $$select (public.bilan_annuel_agence(t.id('org_chloe'), t.an(), t.id('m3')) -> 'depenses_sans_logement' ->> 'autre_deductible')$$, '7000');
select t.vaut('le bilan de M1 ne porte pas la dépense sans logement de M3', $$select (public.bilan_annuel_agence(t.id('org_chloe'), t.an(), t.id('m1')) -> 'depenses_sans_logement')::text$$, '{}');
select t.vaut('le bilan d''un mandat ne porte pas les frais de l''agence', $$select (public.bilan_annuel_agence(t.id('org_chloe'), t.an(), t.id('m1')) -> 'frais_agence')::text$$, '{}');
select t.vaut('le mandat est nommé dans le bilan', $$select public.bilan_annuel_agence(t.id('org_chloe'), t.an(), t.id('m1')) -> 'mandat' ->> 'proprietaire'$$, 'Paul Dupont');
select t.refuse('un mandat d''un autre compte', $$select public.bilan_annuel_agence(t.id('org_chloe'), t.an(), t.id('p1'))$$, 'GF355');
select t.vaut('vue globale du bilan : les trois logements actifs, les frais de l''agence à part',
  $$select string_agg(x ->> 'designation', ',' order by x ->> 'designation') || ' / ' || (public.bilan_annuel_agence(t.id('org_chloe'), t.an()) -> 'frais_agence' ->> 'gestion')
    from jsonb_array_elements(public.bilan_annuel_agence(t.id('org_chloe'), t.an()) -> 'lots') x$$, 'A1,A2,B1 / 5000');

-- Les dépenses « Tous » existantes (saisies avant la migration) : ni réparties, ni perdues ----------------------------
reset role;
insert into public.depenses (organisation_id, date_paiement, libelle, montant_cents, categorie)
  values (t.id('org_chloe'), current_date, 'Taxe foncière (ancien « Tous »)', 80000, 'taxe_fonciere') returning id \gset ancien_
insert into t.ids values ('d_tous', :'ancien_id');
update public.depenses set ecriture_id = private.ecrire_depense(t.id('org_chloe'), id, null, 'taxe_fonciere', 80000, current_date, 'Taxe foncière (ancien « Tous »)') where id = t.id('d_tous');
select t.connecter(t.id('chloe'));
select t.vaut('l''ancien « Tous » est signalé à réaffecter', $$select count(*) || '/' || sum(montant_cents) from public.depenses_a_reaffecter(t.id('org_chloe'))$$, '1/80000');
select t.vaut('il n''est réparti sur aucun logement', $$select t.par_lot()$$, 'A1=37501 A2=67500 B1=30000 sans logement=7000');
select t.vaut('il n''entre pas dans le CRG d''un mandat', $$select s ->> 'depenses_cents' from public.simuler_crg(t.id('m1'), current_date - 30, current_date) s$$, '105001');
select t.vaut('ni dans le bilan d''un mandat', $$select t.lots_du_bilan(t.id('m2'))$$, 'B1:70000:30000');
select t.vaut('le décompte « à réaffecter » est donné avec le bilan', $$select (public.bilan_annuel_agence(t.id('org_chloe'), t.an(), t.id('m2')) -> 'a_reaffecter')::text$$, '{"nombre": 1, "montant_cents": 80000}');
select t.vaut('la ligne saisie n''a pas été réécrite', $$select count(*) from public.depenses where id = t.id('d_tous') and lot_id is null and mandat_id is null and immeuble_id is null and not frais_agence$$, '1');

-- Vue globale de l'agence ---------------------------------------------------------------------------------------------
select t.vaut('vue globale : loyers par mandat (50 000 pour M1, 70 000 pour M2)',
  $$select string_agg((x ->> 'numero') || '=' || (x ->> 'loyers_cents'), ' ' order by (x ->> 'numero')::int) from jsonb_array_elements(public.rapport_agence(t.id('org_chloe'), t.an()) -> 'mandats') x$$, '1=50000 2=70000 3=0');
select t.vaut('dépenses imputées par propriétaire (M3 comprend sa dépense sans logement)',
  $$select string_agg((x ->> 'numero') || '=' || (x ->> 'depenses_proprietaire_cents'), ' ' order by (x ->> 'numero')::int) from jsonb_array_elements(public.rapport_agence(t.id('org_chloe'), t.an()) -> 'mandats') x$$, '1=105001 2=30000 3=7000');
select t.vaut('frais propres de l''agence et dépenses à réaffecter, à part', $$select (public.rapport_agence(t.id('org_chloe'), t.an()) -> 'frais_agence' ->> 'gestion') || '/' || (public.rapport_agence(t.id('org_chloe'), t.an()) -> 'a_reaffecter' ->> 'nombre')$$, '5000/1');
select t.vaut('aucun honoraire tant qu''aucun CRG n''est validé', $$select sum((x ->> 'honoraires_ht_cents')::int) from jsonb_array_elements(public.rapport_agence(t.id('org_chloe'), t.an()) -> 'mandats') x$$, '0');

-- Réaffectation : tracée, comptable (contrepassation), réversible -----------------------------------------------------
select t.refuse('on ne réaffecte pas vers « Tous »', $$select public.reaffecter_depense(t.id('d_tous'), 'tous', null)$$, 'GF350');
select t.refuse('on ne réaffecte pas une dépense déjà rattachée', $$select public.reaffecter_depense(t.id('d_m1'), 'mandat', t.id('m2'))$$, 'GF353');
select t.refuse('ni vers l''immeuble mixte', $$select public.reaffecter_depense(t.id('d_tous'), 'immeuble', t.id('i2'))$$, 'GF351');
select t.refuse('annuler une réaffectation qui n''existe pas', $$select public.annuler_reaffectation_depense(t.id('d_tous'))$$, 'GF354');
select t.connecter(t.id('denis'));
select t.refuse('un lecteur ne réaffecte pas', $$select public.reaffecter_depense(t.id('d_tous'), 'mandat', t.id('m2'))$$, '42501');
select t.vaut('mais il lit la liste à réaffecter', $$select count(*) from public.depenses_a_reaffecter(t.id('org_chloe'))$$, '1');
select t.connecter(t.id('chloe'));
insert into t.ids select 'reaff', public.reaffecter_depense(t.id('d_tous'), 'mandat', t.id('m2'));
select t.vaut('la dépense est maintenant au mandat M2', $$select count(*) from public.depenses where id = t.id('d_tous') and mandat_id = t.id('m2')$$, '1');
select t.vaut('elle n''est plus à réaffecter', $$select count(*) from public.depenses_a_reaffecter(t.id('org_chloe'))$$, '0');
select t.vaut('elle entre dans le bilan de M2 (30 000 + 80 000 sur B1)', $$select t.lots_du_bilan(t.id('m2'))$$, 'B1:70000:110000');
select t.vaut('et dans son CRG', $$select s ->> 'depenses_cents' from public.simuler_crg(t.id('m2'), current_date - 30, current_date) s$$, '110000');
select t.vaut('mais pas dans celui de M1', $$select s ->> 'depenses_cents' from public.simuler_crg(t.id('m1'), current_date - 30, current_date) s$$, '105001');
select t.vaut('la trace garde l''avant et l''après', $$select (avant ->> 'mandat_id' is null)::text || '/' || (apres ->> 'mandat_id' = t.id('m2')::text)::text from public.depenses_reaffectations where id = t.id('reaff')$$, 'true/true');
select t.vaut('l''ancienne écriture est contrepassée, jamais modifiée', $$select count(*) from public.ecritures where contrepasse_de is not null and libelle like 'Réaffectation%'$$, '1');
select t.vaut('la nouvelle écriture est sur les fonds du propriétaire (404)', $$select count(*) from public.ecriture_lignes el join public.comptes c on c.id = el.compte_id join public.depenses d on d.ecriture_id = el.ecriture_id where c.numero = '404' and el.debit_cents = 80000 and d.id = t.id('d_tous')$$, '1');
select t.refuse('une seconde réaffectation directe est refusée', $$select public.reaffecter_depense(t.id('d_tous'), 'mandat', t.id('m1'))$$, 'GF353');
select public.annuler_reaffectation_depense(t.id('d_tous'));
select t.vaut('annulée : la dépense redevient à réaffecter', $$select count(*) from public.depenses_a_reaffecter(t.id('org_chloe'))$$, '1');
select t.vaut('et sort du bilan de M2', $$select t.lots_du_bilan(t.id('m2'))$$, 'B1:70000:30000');
select t.vaut('la trace reste, marquée annulée', $$select (annule_le is not null)::text from public.depenses_reaffectations where id = t.id('reaff')$$, 'true');
select t.refuse('annuler deux fois', $$select public.annuler_reaffectation_depense(t.id('d_tous'))$$, 'GF354');
-- Réaffectation aux frais de l'agence : même fonds (512), aucune contrepassation de plus.
insert into t.ids select 'reaff2', public.reaffecter_depense(t.id('d_tous'), 'agence', null);
select t.vaut('en frais d''agence : sorti du rapport des mandants, compté dans les frais', $$select (public.rapport_agence(t.id('org_chloe'), t.an()) -> 'frais_agence' ->> 'gestion') || '/' || (public.rapport_agence(t.id('org_chloe'), t.an()) -> 'frais_agence' ->> 'taxe_fonciere')$$, '5000/80000');
select t.vaut('les fonds étant les mêmes, l''écriture n''a pas été refaite', $$select (ecriture_nouvelle is null and ecriture_contrepasse is null)::text from public.depenses_reaffectations where id = t.id('reaff2')$$, 'true');
select public.annuler_reaffectation_depense(t.id('d_tous'));
-- Rattachée à un logement du mandat M1 puis annulée : même chemin.
select public.reaffecter_depense(t.id('d_tous'), 'logement', t.id('a2'));
select t.vaut('rattachée au logement A2', $$select t.lots_du_bilan(t.id('m1'))$$, 'A1:50000:37501 A2:0:147500');

-- Honoraires et TVA : ceux des CRG validés ------------------------------------------------------------------------------
select public.valider_crg(t.id('m1'), current_date - 30, current_date);
select t.vaut('honoraires de M1 : 7 % de 500 € = 35 € HT, TVA 7 €', $$select (x ->> 'honoraires_ht_cents') || '/' || (x ->> 'tva_cents') || '/' || (x ->> 'nb_crg') from jsonb_array_elements(public.rapport_agence(t.id('org_chloe'), t.an()) -> 'mandats') x where x ->> 'numero' = '1'$$, '3500/700/1');
select t.vaut('M2, sans CRG : aucun honoraire', $$select (x ->> 'honoraires_ht_cents') || '/' || (x ->> 'nb_crg') from jsonb_array_elements(public.rapport_agence(t.id('org_chloe'), t.an()) -> 'mandats') x where x ->> 'numero' = '2'$$, '0/0');
select t.vaut('honoraires dans le bilan d''un mandat', $$select public.bilan_annuel_agence(t.id('org_chloe'), t.an(), t.id('m1')) -> 'honoraires' ->> 'ht_cents'$$, '3500');
select t.vaut('le bilan d''un autre mandat ne porte pas ces honoraires', $$select public.bilan_annuel_agence(t.id('org_chloe'), t.an(), t.id('m2')) -> 'honoraires' ->> 'ht_cents'$$, '0');

-- Cloisonnement entre comptes ------------------------------------------------------------------------------------------
select t.connecter(t.id('bruno'));
select t.refuse('un autre compte ne lit pas la vue globale', $$select public.rapport_agence(t.id('org_chloe'), t.an())$$, '42501');
select t.refuse('ni le bilan d''un mandat', $$select public.bilan_annuel_agence(t.id('org_chloe'), t.an(), t.id('m1'))$$, '42501');
select t.refuse('ni les dépenses à réaffecter', $$select * from public.depenses_a_reaffecter(t.id('org_chloe'))$$, '42501');
select t.refuse('ne réaffecte pas', $$select public.reaffecter_depense(t.id('d_tous'), 'mandat', t.id('m2'))$$, '42501');
select t.refuse('n''annule pas', $$select public.annuler_reaffectation_depense(t.id('d_tous'))$$, '42501');
select t.refuse('ne saisit pas chez elle', $$select public.enregistrer_depense_rattachee(t.id('org_chloe'), 'mandat', t.id('m1'), current_date, 'X', null, 100, 'travaux')$$, '42501');
select t.vaut('ne voit pas les traces de réaffectation', $$select count(*) from public.depenses_reaffectations$$, '0');
select t.vaut('son propre compte agence est vide', $$select jsonb_array_length(public.rapport_agence(t.id('org_bruno'), t.an()) -> 'mandats')$$, '0');
select t.refuse('un de ses mandats n''est pas ceux d''un autre compte', $$select public.bilan_annuel_agence(t.id('org_bruno'), t.an(), t.id('m1'))$$, 'GF355');
select t.refuse('il ne rattache pas sa dépense à un mandat de Chloé', $$select public.enregistrer_depense_rattachee(t.id('org_bruno'), 'mandat', t.id('m1'), current_date, 'X', null, 100, 'travaux')$$, 'GF351');
