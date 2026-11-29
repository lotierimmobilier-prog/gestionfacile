-- Logo du bailleur sur la quittance du locataire : seulement avec un lien valable.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.role('service_role');
update public.abonnements set plan_code = 'plus', statut = 'actif' where organisation_id = t.id('org_alice');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'A') returning id)
insert into t.ids select 'bail_a', public.creer_location(t.id('org_alice'), l.id, '{"nom":"Durand"}', jsonb_build_object('type', 'vide', 'date_debut', current_date - 20, 'loyer_cents', 60000)) from l;
create temp table jetons (nom text, jeton text) on commit drop;
grant all on jetons to public;
insert into jetons select 'a', public.creer_acces_locataire(t.id('bail_a'));

select t.role('anon');
select t.vaut('sans logo choisi, rien n''est rendu', $$select coalesce((public.espace_logo((select jeton from jetons where nom = 'a')))::text, 'null')$$, 'null');
select t.connecter(t.id('alice'));
insert into public.organisation_marque (organisation_id, couleur, logo_type, logo_base64) values (t.id('org_alice'), '#0f5c4a', 'image/png', 'iVBORw0KGgo=');
select t.role('anon');
select t.vaut('le lien valable rend le logo', $$select (public.espace_logo((select jeton from jetons where nom = 'a')))->>'logo_type'$$, 'image/png');
select t.vaut('un lien inventé ne rend rien', $$select coalesce((public.espace_logo(repeat('a', 64)))::text, 'null')$$, 'null');
select t.vaut('un lien trop court non plus', $$select coalesce((public.espace_logo('abc'))::text, 'null')$$, 'null');
select t.connecter(t.id('alice'));
select public.revoquer_acces_locataire(t.id('bail_a'));
select t.role('anon');
select t.vaut('un lien révoqué ne rend plus rien', $$select coalesce((public.espace_logo((select jeton from jetons where nom = 'a')))::text, 'null')$$, 'null');
