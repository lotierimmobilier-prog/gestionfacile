-- Relances d'impayés : délais réglables par compte.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'A'), (t.id('org_alice'), 'B') returning id, designation)
insert into t.ids select 'lot_' || lower(designation), id from l;
-- Retard de 4 jours pour A, de 8 jours pour B.
insert into t.ids select 'bail_' || x.nom, public.creer_location(t.id('org_alice'), t.id('lot_' || x.nom), jsonb_build_object('nom', 'Loc ' || x.nom),
  jsonb_build_object('type', 'vide', 'date_debut', current_date - x.jours, 'loyer_cents', 60000))
  from (values ('a', 4), ('b', 8)) x(nom, jours);

select t.vaut('par défaut : 4 jours, pas encore de relance', $$select public.relance_a_faire(t.id('bail_a')) is null$$, 'true');
select t.vaut('par défaut : 8 jours, relance simple (J+6)', $$select public.relance_a_faire(t.id('bail_b')) ->> 'niveau'$$, '1');
select t.vaut('les délais par défaut sont lus pour le compte', $$select string_agg(jours::text, ',' order by niveau) from public.relances_delais_du_compte(t.id('org_alice'))$$, '6,12,15,30');
select t.vaut('aucun n''est personnalisé', $$select count(*) from public.relances_delais_du_compte(t.id('org_alice')) where personnalise$$, '0');

-- Alice avance ses relances : J+3, J+8, J+15, J+25.
select public.regler_delais_relances(t.id('org_alice'), array[3, 8, 15, 25]);
select t.vaut('les nouveaux délais sont lus', $$select string_agg(jours::text, ',' order by niveau) from public.relances_delais_du_compte(t.id('org_alice'))$$, '3,8,15,25');
select t.vaut('le délai par défaut reste connu', $$select string_agg(jours_defaut::text, ',' order by niveau) from public.relances_delais_du_compte(t.id('org_alice'))$$, '6,12,15,30');
select t.vaut('4 jours de retard : relance simple dès J+3', $$select public.relance_a_faire(t.id('bail_a')) ->> 'niveau'$$, '1');
select t.vaut('8 jours de retard : seconde relance dès J+8', $$select public.relance_a_faire(t.id('bail_b')) ->> 'niveau'$$, '2');
select t.vaut('les relances à faire suivent ces délais', $$select count(*) from public.relances_a_faire$$, '2');

-- Reculer les délais ne supprime rien et n'en crée pas : le niveau déjà relancé n'est pas redemandé.
insert into t.ids select 'r_b', public.enregistrer_relance(t.id('bail_b'));
select public.regler_delais_relances(t.id('org_alice'), array[10, 20, 30, 60]);
select t.vaut('une relance déjà faite reste enregistrée', $$select count(*) from public.relances where id = t.id('r_b')$$, '1');
select t.vaut('avec des délais plus longs, rien à faire à 8 jours', $$select count(*) from public.relances_a_faire$$, '0');

-- Validation -----------------------------------------------------------------------------------------------
select t.refuse('un délai nul', $$select public.regler_delais_relances(t.id('org_alice'), array[0, 5, 10, 20])$$, 'GF072');
select t.refuse('un délai trop long', $$select public.regler_delais_relances(t.id('org_alice'), array[5, 10, 20, 91])$$, 'GF072');
select t.refuse('des délais qui ne vont pas en augmentant', $$select public.regler_delais_relances(t.id('org_alice'), array[5, 10, 10, 20])$$, 'GF072');
select t.refuse('un délai manquant', $$select public.regler_delais_relances(t.id('org_alice'), array[5, 10, 20])$$, 'GF072');
select t.refuse('un délai vide', $$select public.regler_delais_relances(t.id('org_alice'), array[5, null, 20, 30])$$, 'GF072');
select t.vaut('un refus ne change rien', $$select string_agg(jours::text, ',' order by niveau) from public.relances_delais_du_compte(t.id('org_alice'))$$, '10,20,30,60');

-- Rétablir les délais par défaut.
select public.regler_delais_relances(t.id('org_alice'), null);
select t.vaut('délais par défaut rétablis', $$select string_agg(jours::text, ',' order by niveau) from public.relances_delais_du_compte(t.id('org_alice'))$$, '6,12,15,30');

-- Cloisonnement ----------------------------------------------------------------------------------------------
select public.regler_delais_relances(t.id('org_alice'), array[3, 8, 15, 25]);
select t.connecter(t.id('bruno'));
select t.vaut('un autre compte garde ses délais par défaut', $$select string_agg(jours::text, ',' order by niveau) from public.relances_delais_du_compte(t.id('org_bruno'))$$, '6,12,15,30');
select t.refuse('ne lit pas les délais d''Alice', $$select * from public.relances_delais_du_compte(t.id('org_alice'))$$, '42501');
select t.refuse('ne règle pas les délais d''Alice', $$select public.regler_delais_relances(t.id('org_alice'), array[1, 2, 3, 4])$$, '42501');
select t.vaut('ne voit aucune ligne de délai d''Alice', $$select count(*) from public.relances_delais$$, '0');
select t.connecter(t.id('denis'));
select t.vaut('le lecteur lit les délais', $$select string_agg(jours::text, ',' order by niveau) from public.relances_delais_du_compte(t.id('org_alice'))$$, '3,8,15,25');
select t.refuse('mais ne les règle pas', $$select public.regler_delais_relances(t.id('org_alice'), array[1, 2, 3, 4])$$, '42501');
