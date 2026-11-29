-- Tâches et échéances : cloisonnement, droits, répétition.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_bruno'), 'Z') returning id) insert into t.ids select 'lot_z', id from l;
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'A') returning id) insert into t.ids select 'lot_a', id from l;
with c as (insert into public.rappels (organisation_id, lot_id, titre, echeance, repetition) values (t.id('org_alice'), t.id('lot_a'), 'Renouveler l''assurance PNO', '2026-01-31', 'annuelle') returning id) insert into t.ids select 'r1', id from c;
with c as (insert into public.rappels (organisation_id, titre, echeance) values (t.id('org_alice'), 'Relever le compteur', current_date + 3) returning id) insert into t.ids select 'r2', id from c;

select t.refuse('un titre vide', $$insert into public.rappels (organisation_id, titre, echeance) values (t.id('org_alice'), '  ', current_date)$$);
select t.refuse('une répétition inconnue', $$insert into public.rappels (organisation_id, titre, echeance, repetition) values (t.id('org_alice'), 'X', current_date, 'souvent')$$);
select t.refuse('une échéance obligatoire', $$insert into public.rappels (organisation_id, titre) values (t.id('org_alice'), 'X')$$);
select t.refuse('un logement d''un autre compte', $$insert into public.rappels (organisation_id, lot_id, titre, echeance) values (t.id('org_alice'), t.id('lot_z'), 'X', current_date)$$, 'GF170');

-- Répétition annuelle : la suivante est créée à la date suivante.
select public.terminer_rappel(t.id('r1'));
select t.vaut('la tâche répétée est cochée', $$select (fait_le = current_date)::text from public.rappels where id = t.id('r1')$$, 'true');
select t.vaut('et la suivante tombe un an plus tard, même logement', $$select (echeance = date '2027-01-31')::text || '/' || (lot_id = t.id('lot_a'))::text from public.rappels where fait_le is null and titre like 'Renouveler%'$$, 'true/true');
select t.vaut('cocher une tâche sans répétition n''en crée pas', $$select (public.terminer_rappel(t.id('r2'))) is null$$, 'true');
select t.vaut('cocher deux fois ne crée rien de plus', $$select (public.terminer_rappel(t.id('r2'))) is null$$, 'true');
select t.vaut('trois tâches au total', $$select count(*) from public.rappels$$, '3');

select t.connecter(t.id('bruno'));
select t.vaut('un autre compte ne voit aucune tâche d''Alice', $$select count(*) from public.rappels where organisation_id = t.id('org_alice')$$, '0');
select t.refuse('et ne les coche pas', $$select public.terminer_rappel(t.id('r2'))$$, '42501');
select t.connecter(t.id('denis'));
select t.vaut('le lecteur voit les tâches', $$select count(*) from public.rappels$$, '3');
select t.refuse('mais ne crée rien', $$insert into public.rappels (organisation_id, titre, echeance) values (t.id('org_alice'), 'Lecteur', current_date)$$);
select t.refuse('ni ne coche', $$select public.terminer_rappel((select id from public.rappels where fait_le is null limit 1))$$, '42501');
