-- Colocation : ajouter et retirer des colocataires, répartition du loyer, droits et cloisonnement.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'Colocation rue des Lilas') returning id)
insert into t.ids select 'bail', public.creer_location(t.id('org_alice'), l.id, '{"prenom":"Hugo","nom":"Marty","email":"hugo@exemple.test"}', jsonb_build_object('type', 'vide', 'date_debut', current_date - 20, 'loyer_cents', 90000, 'charges_cents', 15000)) from l;
insert into t.ids select 'hugo', locataire_id from public.bail_parties where bail_id = t.id('bail');

select t.vaut('un bail compte un locataire au départ', $$select count(*) from public.bail_parties where bail_id = t.id('bail')$$, '1');
insert into t.ids select 'lea', public.ajouter_colocataire(t.id('bail'), '{"prenom":"Léa","nom":"Roux","email":"lea@exemple.test"}');
insert into t.ids select 'sam', public.ajouter_colocataire(t.id('bail'), '{"prenom":"Sam","nom":"Petit"}');
select t.vaut('trois colocataires', $$select count(*) from public.bail_parties where bail_id = t.id('bail')$$, '3');
select t.refuse('un nom vide', $$select public.ajouter_colocataire(t.id('bail'), '{"prenom":"X","nom":"  "}')$$, 'GF230');
select t.refuse('la même personne deux fois', $$select public.ajouter_colocataire(t.id('bail'), jsonb_build_object('id', t.id('lea')))$$, 'GF230');
select t.refuse('un locataire d''un autre compte', $$select public.ajouter_colocataire(t.id('bail'), jsonb_build_object('id', gen_random_uuid()))$$, 'GF230');

-- Répartition
select public.regler_quotes_parts(t.id('bail'), jsonb_build_array(
  jsonb_build_object('locataire_id', t.id('hugo'), 'bp', 4000), jsonb_build_object('locataire_id', t.id('lea'), 'bp', 3500), jsonb_build_object('locataire_id', t.id('sam'), 'bp', 2500)));
select t.vaut('la répartition est gardée', $$select string_agg(quote_part_bp::text, '/' order by quote_part_bp desc) from public.bail_parties where bail_id = t.id('bail')$$, '4000/3500/2500');
select t.refuse('une somme qui n''est pas 100 %', $$select public.regler_quotes_parts(t.id('bail'), jsonb_build_array(
  jsonb_build_object('locataire_id', t.id('hugo'), 'bp', 4000), jsonb_build_object('locataire_id', t.id('lea'), 'bp', 3500), jsonb_build_object('locataire_id', t.id('sam'), 'bp', 2000)))$$, 'GF230');
select t.refuse('un colocataire oublié', $$select public.regler_quotes_parts(t.id('bail'), jsonb_build_array(
  jsonb_build_object('locataire_id', t.id('hugo'), 'bp', 5000), jsonb_build_object('locataire_id', t.id('lea'), 'bp', 5000)))$$, 'GF230');
select t.refuse('une part nulle', $$select public.regler_quotes_parts(t.id('bail'), jsonb_build_array(
  jsonb_build_object('locataire_id', t.id('hugo'), 'bp', 5000), jsonb_build_object('locataire_id', t.id('lea'), 'bp', 5000), jsonb_build_object('locataire_id', t.id('sam'), 'bp', 0)))$$, 'GF230');
select t.refuse('un colocataire cité deux fois', $$select public.regler_quotes_parts(t.id('bail'), jsonb_build_array(
  jsonb_build_object('locataire_id', t.id('hugo'), 'bp', 5000), jsonb_build_object('locataire_id', t.id('hugo'), 'bp', 2500), jsonb_build_object('locataire_id', t.id('sam'), 'bp', 2500)))$$, 'GF230');
select t.vaut('un refus laisse la répartition intacte', $$select count(*) from public.bail_parties where bail_id = t.id('bail') and quote_part_bp is not null$$, '3');

-- Ajouter ou retirer efface la répartition
insert into t.ids select 'zoe', public.ajouter_colocataire(t.id('bail'), '{"prenom":"Zoé","nom":"Blanc"}');
select t.vaut('ajouter un colocataire efface la répartition', $$select count(*) from public.bail_parties where bail_id = t.id('bail') and quote_part_bp is not null$$, '0');
select public.retirer_colocataire(t.id('bail'), t.id('zoe'));
select t.vaut('retirer un colocataire le sort du bail', $$select count(*) from public.bail_parties where bail_id = t.id('bail')$$, '3');
select t.refuse('retirer quelqu''un qui n''est pas au bail', $$select public.retirer_colocataire(t.id('bail'), t.id('zoe'))$$, 'GF230');
select public.regler_quotes_parts(t.id('bail'), null);
select t.vaut('effacer la répartition = colocation solidaire', $$select count(*) from public.bail_parties where bail_id = t.id('bail') and quote_part_bp is not null$$, '0');

-- Limite et dernier locataire
select public.ajouter_colocataire(t.id('bail'), '{"nom":"Quatre"}'), public.ajouter_colocataire(t.id('bail'), '{"nom":"Cinq"}'), public.ajouter_colocataire(t.id('bail'), '{"nom":"Six"}');
select t.refuse('un septième colocataire', $$select public.ajouter_colocataire(t.id('bail'), '{"nom":"Sept"}')$$, 'GF230');
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'Studio') returning id)
insert into t.ids select 'bail2', public.creer_location(t.id('org_alice'), l.id, '{"nom":"Seul"}', jsonb_build_object('type', 'vide', 'date_debut', current_date - 5, 'loyer_cents', 40000)) from l;
select t.refuse('le dernier locataire ne se retire pas', $$select public.retirer_colocataire(t.id('bail2'), (select locataire_id from public.bail_parties where bail_id = t.id('bail2')))$$, 'GF230');

-- Droits
select t.connecter(t.id('bruno'));
select t.refuse('un autre compte n''ajoute personne chez Alice', $$select public.ajouter_colocataire(t.id('bail'), '{"nom":"Intrus"}')$$, '42501');
select t.refuse('ni ne règle la répartition', $$select public.regler_quotes_parts(t.id('bail'), null)$$, '42501');
select t.connecter(t.id('denis'));
select t.refuse('le lecteur n''ajoute personne', $$select public.ajouter_colocataire(t.id('bail2'), '{"nom":"Lecteur"}')$$, '42501');
select t.refuse('ni ne retire', $$select public.retirer_colocataire(t.id('bail'), t.id('lea'))$$, '42501');
