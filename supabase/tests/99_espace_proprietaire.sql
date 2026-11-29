-- Espace du propriétaire : lien personnel, ce qu'il voit, cloisonnement entre propriétaires, Pro seulement.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('chloe'));
insert into t.ids select 'org_agence', public.creer_organisation('Agence Test', 'agence');
select t.role('service_role');
update public.abonnements set plan_code = 'pro', statut = 'actif' where organisation_id = t.id('org_agence');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_agence'), t.id('denis'), 'lecteur');
select t.connecter(t.id('chloe'));
insert into t.ids select 'paul', public.creer_proprietaire(t.id('org_agence'), '{"civilite":"M.","prenom":"Paul","nom":"Dupont","email":"paul@exemple.test"}');
insert into t.ids select 'lea', public.creer_proprietaire(t.id('org_agence'), '{"civilite":"Mme","prenom":"Léa","nom":"Martin"}');
insert into t.ids select 'm_paul', public.creer_mandat(t.id('paul'), current_date - 400, 7.00, 20.00);
insert into t.ids select 'm_lea', public.creer_mandat(t.id('lea'), current_date - 400, 6.00, 20.00);
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_agence'), 'Lot Paul'), (t.id('org_agence'), 'Lot Léa') returning id, designation)
insert into t.ids select case designation when 'Lot Paul' then 'lot_p' else 'lot_l' end, id from l;
select public.rattacher_lot(t.id('lot_p'), t.id('m_paul'));
select public.rattacher_lot(t.id('lot_l'), t.id('m_lea'));
insert into t.ids select 'bail_p', public.creer_location(t.id('org_agence'), t.id('lot_p'), '{"nom":"Durand"}', jsonb_build_object('type', 'vide', 'date_debut', current_date - 20, 'loyer_cents', 60000));
select public.enregistrer_paiement(t.id('bail_p'), 60000, current_date - 15, 'virement', 'locataire', null);
insert into t.ids select 'crg_p', public.valider_crg(t.id('m_paul'), current_date - 20, current_date - 1);
create temp table jetons (nom text, jeton text) on commit drop;
grant all on jetons to public;

-- Qui crée le lien
select t.connecter(t.id('alice'));
select t.refuse('un compte particulier ne donne pas d''espace de propriétaire', $$select public.creer_acces_proprietaire(t.id('paul'))$$, '42501');
select t.connecter(t.id('denis'));
select t.refuse('un lecteur non plus', $$select public.creer_acces_proprietaire(t.id('paul'))$$, '42501');
select t.connecter(t.id('chloe'));
insert into jetons select 'paul', public.creer_acces_proprietaire(t.id('paul'));
insert into jetons select 'lea', public.creer_acces_proprietaire(t.id('lea'));
select t.vaut('le lien fait 64 caractères', $$select length(jeton) from jetons where nom = 'paul'$$, '64');
select t.refuse('la table des liens n''est lisible par personne côté client', $$select count(*) from public.acces_proprietaires$$);
select t.vaut('l''écran des mandats sait qui a un lien actif', $$select array_length(public.proprietaires_avec_acces(t.id('org_agence')), 1)$$, '2');

-- Ce que voit Paul
select t.role('anon');
select t.vaut('le propriétaire voit son nom et son mandat', $$select (public.espace_proprietaire((select jeton from jetons where nom = 'paul')))->>'proprietaire' || ' / mandat ' || ((public.espace_proprietaire((select jeton from jetons where nom = 'paul')))->'mandats'->0->>'numero')$$, 'M. Paul Dupont / mandat 1');
select t.vaut('son logement avec son locataire et son loyer', $$select ((public.espace_proprietaire((select jeton from jetons where nom = 'paul')))->'mandats'->0->'logements'->0->>'locataire') || '/' || ((public.espace_proprietaire((select jeton from jetons where nom = 'paul')))->'mandats'->0->'logements'->0->>'loyer_cents')$$, 'Durand/60000');
select t.vaut('un seul logement : le sien', $$select jsonb_array_length((public.espace_proprietaire((select jeton from jetons where nom = 'paul')))->'mandats'->0->'logements')$$, '1');
select t.vaut('son compte rendu de gestion validé', $$select jsonb_array_length((public.espace_proprietaire((select jeton from jetons where nom = 'paul')))->'crg')$$, '1');
select t.vaut('le nom de l''agence est rendu', $$select (public.espace_proprietaire((select jeton from jetons where nom = 'paul')))->'agence'->>'nom'$$, 'Agence Test');

-- Cloisonnement entre propriétaires
select t.vaut('Léa ne voit ni le logement ni le compte rendu de Paul', $$select jsonb_array_length((public.espace_proprietaire((select jeton from jetons where nom = 'lea')))->'mandats'->0->'logements') || '/' || jsonb_array_length((public.espace_proprietaire((select jeton from jetons where nom = 'lea')))->'crg')$$, '1/0');
select t.vaut('Léa ne télécharge pas le compte rendu de Paul', $$select coalesce((public.crg_proprietaire((select jeton from jetons where nom = 'lea'), t.id('crg_p')))::text, 'null')$$, 'null');
select t.vaut('Paul télécharge le sien', $$select (public.crg_proprietaire((select jeton from jetons where nom = 'paul'), t.id('crg_p')))->>'mandat_numero'$$, '1');
select t.vaut('un lien inventé ne donne rien', $$select coalesce((public.espace_proprietaire(repeat('a', 64)))::text, 'null')$$, 'null');
select t.vaut('un lien trop court non plus', $$select coalesce((public.espace_proprietaire('abc'))::text, 'null')$$, 'null');
select t.vaut('ni le compte rendu avec un lien inventé', $$select coalesce((public.crg_proprietaire(repeat('a', 64), t.id('crg_p')))::text, 'null')$$, 'null');

-- Révocation et remplacement
select t.connecter(t.id('chloe'));
insert into jetons select 'paul2', public.creer_acces_proprietaire(t.id('paul'));
select t.role('anon');
select t.vaut('un nouveau lien remplace l''ancien', $$select coalesce((public.espace_proprietaire((select jeton from jetons where nom = 'paul')))::text, 'null')$$, 'null');
select t.vaut('le nouveau marche', $$select (public.espace_proprietaire((select jeton from jetons where nom = 'paul2')))->>'proprietaire'$$, 'M. Paul Dupont');
select t.connecter(t.id('chloe'));
select public.revoquer_acces_proprietaire(t.id('paul'));
select t.role('anon');
select t.vaut('un lien révoqué ne donne plus rien', $$select coalesce((public.espace_proprietaire((select jeton from jetons where nom = 'paul2')))::text, 'null')$$, 'null');

-- Plus d'offre Pro : plus d'espace
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_agence');
select t.role('anon');
select t.vaut('une agence qui quitte l''offre Pro ferme les espaces', $$select coalesce((public.espace_proprietaire((select jeton from jetons where nom = 'lea')))::text, 'null')$$, 'null');
