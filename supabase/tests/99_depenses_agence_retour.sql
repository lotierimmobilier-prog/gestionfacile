-- Migration 72 : migration, retour arrière, migration. Le retour remet les fonctions d'avant, la remigration rétablit la règle.
select t.connecter(t.id('chloe'));
insert into t.ids select 'org_chloe', public.creer_organisation('Agence Chloé', 'agence');
insert into t.ids select 'p1', public.creer_proprietaire(t.id('org_chloe'), '{"prenom":"Paul","nom":"Dupont"}');
insert into t.ids select 'm1', public.creer_mandat(t.id('p1'), current_date - 400, 7.00, 20.00);
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_chloe'), 'A1') returning id) insert into t.ids select 'a1', id from l;
select public.rattacher_lot(t.id('a1'), t.id('m1'));
insert into t.ids select 'd1', public.enregistrer_depense(t.id('org_chloe'), t.id('a1'), current_date, 'Serrure', null, 15000, 'travaux');
select t.refuse('avant le retour : « Tous » refusé en agence', $$select public.enregistrer_depense(t.id('org_chloe'), null, current_date, 'Taxe', null, 80000, 'taxe_fonciere')$$, 'GF350');

reset role;
\i retour/20261127000072_depenses_agence_cloisonnees.sql
select t.vaut('retour : les colonnes de la 72 sont retirées', $$select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'depenses' and column_name in ('mandat_id', 'immeuble_id', 'frais_agence')$$, '0');
select t.vaut('retour : la table de trace est retirée', $$select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'depenses_reaffectations'$$, '0');
select t.vaut('retour : les fonctions de la 72 sont retirées', $$select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('rapport_agence', 'bilan_annuel_agence', 'reaffecter_depense', 'enregistrer_depense_rattachee', 'depenses_a_reaffecter')$$, '0');
select t.vaut('retour : la dépense de logement est intacte', $$select count(*) from public.depenses where id = t.id('d1') and lot_id = t.id('a1')$$, '1');
select t.connecter(t.id('chloe'));
select t.vaut('retour : l''ancien comportement est rétabli (« Tous » accepté)', $$select (public.enregistrer_depense(t.id('org_chloe'), null, current_date, 'Taxe', null, 80000, 'taxe_fonciere') is not null)::text$$, 'true');
select t.vaut('retour : le CRG se lit toujours', $$select s ->> 'depenses_cents' from public.simuler_crg(t.id('m1'), current_date - 30, current_date) s$$, '15000');
select t.vaut('retour : le bilan complet se lit toujours', $$select jsonb_array_length(public.bilan_annuel_complet(t.id('org_chloe'), extract(year from current_date)::int) -> 'lots')$$, '1');
select t.vaut('retour : la répartition d''avant est de retour (« Tous » sur le seul logement)', $$select sum(montant_cents) from public.depenses_reparties(t.id('org_chloe'), current_date - 1, current_date)$$, '95000');

reset role;
\i migrations/20261127000072_depenses_agence_cloisonnees.sql
select t.connecter(t.id('chloe'));
select t.vaut('remigration : les colonnes sont revenues', $$select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'depenses' and column_name in ('mandat_id', 'immeuble_id', 'frais_agence')$$, '3');
select t.refuse('remigration : « Tous » de nouveau refusé', $$select public.enregistrer_depense(t.id('org_chloe'), null, current_date, 'Taxe', null, 80000, 'taxe_fonciere')$$, 'GF350');
select t.vaut('remigration : le « Tous » saisi entre-temps est signalé, pas réparti', $$select count(*) || '/' || sum(montant_cents) from public.depenses_a_reaffecter(t.id('org_chloe'))$$, '1/80000');
select t.vaut('remigration : la dépense de logement est toujours là', $$select sum(montant_cents) from public.depenses_reparties(t.id('org_chloe'), current_date - 1, current_date)$$, '15000');
select t.vaut('remigration : le CRG compte la dépense du logement', $$select s ->> 'depenses_cents' from public.simuler_crg(t.id('m1'), current_date - 30, current_date) s$$, '15000');
