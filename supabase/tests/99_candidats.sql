-- Candidats locataires : cloisonnement, droits, cohérence du logement, statuts.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_bruno'), 'Z') returning id) insert into t.ids select 'lot_z', id from l;
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'A') returning id) insert into t.ids select 'lot_a', id from l;
with c as (insert into public.candidats (organisation_id, lot_id, prenom, nom, email, revenus_mensuels_cents) values (t.id('org_alice'), t.id('lot_a'), 'Hugo', 'Marty', 'hugo@exemple.test', 280000) returning id) insert into t.ids select 'c1', id from c;

select t.vaut('un candidat arrive « nouveau »', $$select statut from public.candidats where id = t.id('c1')$$, 'nouveau');
select t.refuse('un nom vide', $$insert into public.candidats (organisation_id, lot_id, nom) values (t.id('org_alice'), t.id('lot_a'), '  ')$$);
select t.refuse('un statut inconnu', $$update public.candidats set statut = 'embauche' where id = t.id('c1')$$);
select t.refuse('une adresse e-mail mal formée', $$insert into public.candidats (organisation_id, lot_id, nom, email) values (t.id('org_alice'), t.id('lot_a'), 'X', 'pas-un-mail')$$);
select t.refuse('des revenus négatifs', $$insert into public.candidats (organisation_id, lot_id, nom, revenus_mensuels_cents) values (t.id('org_alice'), t.id('lot_a'), 'X', -1)$$);
select t.refuse('un logement d''un autre compte', $$insert into public.candidats (organisation_id, lot_id, nom) values (t.id('org_alice'), t.id('lot_z'), 'X')$$, 'GF210');
select t.lignes('le candidat avance de statut', $$update public.candidats set statut = 'visite', date_visite = current_date + 2 where id = t.id('c1')$$, 1);
select t.vaut('statut et date de visite sont gardés', $$select statut || '/' || (date_visite = current_date + 2)::text from public.candidats where id = t.id('c1')$$, 'visite/true');

select t.connecter(t.id('bruno'));
select t.vaut('un autre compte ne voit aucun candidat d''Alice', $$select count(*) from public.candidats$$, '0');
select t.lignes('et ne peut rien modifier', $$update public.candidats set statut = 'refuse'$$, 0);
select t.refuse('ni en créer chez elle', $$insert into public.candidats (organisation_id, lot_id, nom) values (t.id('org_alice'), t.id('lot_a'), 'Intrus')$$);
select t.connecter(t.id('denis'));
select t.vaut('le lecteur voit les candidats', $$select count(*) from public.candidats$$, '1');
select t.refuse('mais n''en crée pas', $$insert into public.candidats (organisation_id, lot_id, nom) values (t.id('org_alice'), t.id('lot_a'), 'Lecteur')$$);
select t.lignes('ni ne supprime', $$delete from public.candidats$$, 0);

select t.connecter(t.id('alice'));
delete from public.candidats where id = t.id('c1');
select t.vaut('le propriétaire efface un candidat', $$select count(*) from public.candidats$$, '0');
