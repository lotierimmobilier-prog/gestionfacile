-- Retour arrière des migrations 70 et 71, puis nouvelle application : migration → retour → migration.
-- (les chemins sont relatifs au dossier supabase/, d'où tourne run.sh)
create function t.mois(p int) returns date language sql stable as $$ select (date_trunc('month', current_date) + make_interval(months => p))::date $$;
create function t.bail(p_lot text, p_debut date, p_reprise jsonb default null) returns uuid language sql as $$
  select public.creer_location(t.id('org_alice'), t.id(p_lot), jsonb_build_object('nom', 'Locataire ' || p_lot),
    jsonb_build_object('type', 'vide', 'date_debut', p_debut, 'loyer_cents', 60000, 'charges_cents', 5000)
    || case when p_reprise is null then '{}'::jsonb else jsonb_build_object('reprise', p_reprise) end) $$;
grant execute on all functions in schema t to authenticated, service_role;

select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'un'), (t.id('org_alice'), 'deux'), (t.id('org_alice'), 'trois') returning id, designation)
insert into t.ids select 'lot_' || designation, id from l;

-- Un bail repris, créé avant le retour : on l'annule pour que le retour soit permis -------------------------------------------------------------
insert into t.ids select 'bail_avant', t.bail('lot_un', t.mois(-6), jsonb_build_object('jusqu_au', t.mois(-1), 'solde_cents', 10000));
select t.vaut('avant le retour : la reprise est active', $$select count(*) from public.reprises_historique where annulee_le is null$$, '1');
select public.annuler_reprise((select id from public.reprises_historique where bail_id = t.id('bail_avant')), 'retour arrière');

select t.role('postgres');
\i retour/20261127000071_solde_location.sql
select t.vaut('retour 71 : la vue retrouve ses cinq colonnes',
  $$select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'baux_soldes'$$, '5');
select t.vaut('retour 71 : la fonction de solde a disparu', $$select count(*) from pg_proc where proname = 'solde_location'$$, '0');
select t.vaut('retour 71 : la vue répond encore (solde = appelé − reçu)', $$select (solde_cents = appele_cents - recu_cents)::text from public.baux_soldes where bail_id = t.id('bail_avant')$$, 'true');

\i retour/20261127000070_reprise_historique.sql
select t.vaut('retour 70 : la colonne de reprise a disparu', $$select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'baux' and column_name = 'reprise_avant'$$, '0');
select t.vaut('retour 70 : les tables de reprise ont disparu', $$select count(*) from pg_tables where schemaname = 'public' and tablename in ('reprises_historique', 'echeances_reprises')$$, '0');
select t.vaut('retour 70 : les fonctions ont disparu', $$select count(*) from pg_proc where proname in ('declarer_loyers_repris', 'annuler_reprise', 'apercu_reprise')$$, '0');
select t.vaut('retour 70 : la nature « reprise » est interdite à nouveau',
  $$select count(*) from pg_constraint where conname = 'echeances_nature_check' and pg_get_constraintdef(oid) like '%reprise%'$$, '0');
select t.connecter(t.id('alice'));
-- L'ancienne création de bail ignore la reprise : tout depuis l'entrée est généré, comme avant la migration.
insert into t.ids select 'bail_ancien', t.bail('lot_deux', t.mois(-6), jsonb_build_object('jusqu_au', t.mois(-1)));
select t.vaut('retour 70 : sans reprise, 6 loyers échus sont en retard (comportement d''avant)',
  $$select count(*) >= 6 from public.echeances_etat where bail_id = t.id('bail_ancien') and en_retard$$, 'true');
select t.vaut('retour 70 : le bail d''avant la migration est intact', $$select count(*) > 0 from public.echeances where bail_id = t.id('bail_avant')$$, 'true');

-- On rejoue les deux migrations ------------------------------------------------------------------------------------------------------------------
select t.role('postgres');
\i migrations/20261127000070_reprise_historique.sql
\i migrations/20261127000071_solde_location.sql
select t.vaut('migration rejouée : la colonne est de retour', $$select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'baux' and column_name = 'reprise_avant'$$, '1');
select t.vaut('migration rejouée : la vue a ses onze colonnes', $$select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'baux_soldes'$$, '11');
select t.vaut('migration rejouée : RLS active sur les nouvelles tables', $$select count(*) from pg_tables where schemaname = 'public' and tablename in ('reprises_historique', 'echeances_reprises') and rowsecurity$$, '2');
select t.connecter(t.id('alice'));
insert into t.ids select 'bail_apres', t.bail('lot_trois', t.mois(-6), jsonb_build_object('jusqu_au', t.mois(-1), 'solde_cents', 0));
select t.vaut('migration rejouée : la reprise fonctionne (aucun loyer antérieur, rien en retard hors mois en cours)',
  $$select count(*) from public.echeances where bail_id = t.id('bail_apres') and periode_debut < t.mois(0)$$, '0');
select t.vaut('migration rejouée : le solde détaillé répond', $$select (en_retard_cents >= 0 and avance_cents = 0)::text from public.solde_location(t.id('bail_apres'))$$, 'true');
select t.connecter(t.id('bruno'));
select t.vaut('migration rejouée : cloisonnement conservé', $$select count(*) from public.baux_soldes$$, '0');
