-- Immeubles : cloisonnement, droits, rattachement des logements.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
with c as (insert into public.immeubles (organisation_id, nom) values (t.id('org_bruno'), 'Immeuble de Bruno') returning id) insert into t.ids select 'imm_bruno', id from c;
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
select t.connecter(t.id('alice'));
with c as (insert into public.immeubles (organisation_id, nom, adresse, code_postal, ville) values (t.id('org_alice'), 'Résidence des Tilleuls', '12 rue des Lilas', '69003', 'Lyon') returning id) insert into t.ids select 'imm', id from c;
with l as (insert into public.lots (organisation_id, designation, immeuble_id) values (t.id('org_alice'), 'T2 étage 1', t.id('imm')), (t.id('org_alice'), 'T3 étage 2', null) returning id, designation)
insert into t.ids select case designation when 'T2 étage 1' then 'lot_1' else 'lot_2' end, id from l;

select t.refuse('un nom vide', $$insert into public.immeubles (organisation_id, nom) values (t.id('org_alice'), '  ')$$);
select t.refuse('un code postal mal formé', $$insert into public.immeubles (organisation_id, nom, code_postal) values (t.id('org_alice'), 'X', '6900')$$);
select t.vaut('un logement se crée dans l''immeuble', $$select count(*) from public.lots where immeuble_id = t.id('imm')$$, '1');
select t.lignes('un autre logement s''y rattache ensuite', $$update public.lots set immeuble_id = t.id('imm') where id = t.id('lot_2')$$, 1);
select t.vaut('l''immeuble compte deux logements', $$select count(*) from public.lots where immeuble_id = t.id('imm')$$, '2');
select t.refuse('on ne rattache pas à l''immeuble d''un autre compte', $$update public.lots set immeuble_id = t.id('imm_bruno') where id = t.id('lot_1')$$, 'GF200');
select t.refuse('ni à la création', $$insert into public.lots (organisation_id, designation, immeuble_id) values (t.id('org_alice'), 'X', t.id('imm_bruno'))$$, 'GF200');
select t.lignes('un logement quitte son immeuble', $$update public.lots set immeuble_id = null where id = t.id('lot_2')$$, 1);

delete from public.immeubles where id = t.id('imm');
select t.vaut('supprimer l''immeuble garde ses logements, détachés', $$select count(*) from public.lots where id = t.id('lot_1') and immeuble_id is null$$, '1');

select t.connecter(t.id('bruno'));
select t.vaut('un autre compte ne voit pas les immeubles d''Alice', $$select count(*) from public.immeubles where organisation_id = t.id('org_alice')$$, '0');
select t.refuse('ni n''en crée chez elle', $$insert into public.immeubles (organisation_id, nom) values (t.id('org_alice'), 'Intrus')$$);
select t.connecter(t.id('alice'));
with c as (insert into public.immeubles (organisation_id, nom) values (t.id('org_alice'), 'Deuxième') returning id) insert into t.ids select 'imm2', id from c;
select t.connecter(t.id('denis'));
select t.vaut('le lecteur voit les immeubles', $$select count(*) from public.immeubles$$, '1');
select t.refuse('mais n''en crée pas', $$insert into public.immeubles (organisation_id, nom) values (t.id('org_alice'), 'Lecteur')$$);
select t.lignes('ni ne modifie', $$update public.immeubles set nom = 'X'$$, 0);
