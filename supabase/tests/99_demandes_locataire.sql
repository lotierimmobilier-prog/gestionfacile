-- Demandes de réparation du locataire : lien valable, limites, cloisonnement, ce que voit le bailleur.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.role('service_role');
update public.abonnements set plan_code = 'plus', statut = 'actif' where organisation_id = t.id('org_alice');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'A'), (t.id('org_alice'), 'B') returning id, designation) insert into t.ids select 'lot_' || lower(designation), id from l;
insert into t.ids select 'bail_a', public.creer_location(t.id('org_alice'), t.id('lot_a'), '{"nom":"Durand"}', jsonb_build_object('type', 'vide', 'date_debut', current_date - 20, 'loyer_cents', 60000));
insert into t.ids select 'bail_b', public.creer_location(t.id('org_alice'), t.id('lot_b'), '{"nom":"Martin"}', jsonb_build_object('type', 'vide', 'date_debut', current_date - 20, 'loyer_cents', 50000));
create temp table jetons (nom text, jeton text) on commit drop;
grant all on jetons to public;
insert into jetons select 'a', public.creer_acces_locataire(t.id('bail_a'));
insert into jetons select 'b', public.creer_acces_locataire(t.id('bail_b'));

select t.role('anon');
select t.vaut('un lien valable dépose une demande', $$select (public.deposer_demande_locataire((select jeton from jetons where nom = 'a'), 'Fuite sous l''évier', 'Depuis hier soir'))->>'statut'$$, 'recu');
select t.vaut('un lien inventé est refusé', $$select (public.deposer_demande_locataire(repeat('a', 64), 'Fuite', 'x'))->>'statut'$$, 'refuse');
select t.vaut('un lien trop court aussi', $$select (public.deposer_demande_locataire('abc', 'Fuite', 'x'))->>'statut'$$, 'refuse');
select t.vaut('un titre trop court est invalide', $$select (public.deposer_demande_locataire((select jeton from jetons where nom = 'a'), 'ab', null))->>'statut'$$, 'invalide');
select t.vaut('un détail trop long aussi', $$select (public.deposer_demande_locataire((select jeton from jetons where nom = 'a'), 'Fuite', repeat('x', 1001)))->>'statut'$$, 'invalide');
select t.vaut('un titre avec des sauts de ligne est nettoyé', $$select (public.deposer_demande_locataire((select jeton from jetons where nom = 'a'), E'Volet\r\n  cassé', null))->>'statut'$$, 'recu');

select t.role('service_role');
select t.vaut('la demande est une intervention « demande » du locataire, au bon logement et à la bonne location', $$select statut || '/' || origine || '/' || (lot_id = t.id('lot_a'))::text || '/' || (bail_id = t.id('bail_a'))::text from public.interventions where titre = 'Fuite sous l''évier'$$, 'demande/locataire/true/true');
select t.vaut('le titre est nettoyé', $$select count(*) from public.interventions where titre = 'Volet cassé'$$, '1');

-- Limite : trois par jour.
select t.role('anon');
select t.vaut('une troisième demande passe', $$select (public.deposer_demande_locataire((select jeton from jetons where nom = 'a'), 'Porte qui grince', null))->>'statut'$$, 'recu');
select t.vaut('la quatrième est refusée pour aujourd''hui', $$select (public.deposer_demande_locataire((select jeton from jetons where nom = 'a'), 'Ampoule grillée', null))->>'statut'$$, 'trop');
select t.vaut('mais la limite est propre à chaque location', $$select (public.deposer_demande_locataire((select jeton from jetons where nom = 'b'), 'Radiateur froid', null))->>'statut'$$, 'recu');

-- Ce que voit le locataire.
select t.vaut('le locataire voit ses trois demandes', $$select jsonb_array_length(public.demandes_locataire((select jeton from jetons where nom = 'a')))$$, '3');
select t.vaut('et pas celles d''une autre location', $$select (public.demandes_locataire((select jeton from jetons where nom = 'b')))->0->>'titre'$$, 'Radiateur froid');
select t.vaut('un lien inventé ne voit rien', $$select jsonb_array_length(public.demandes_locataire(repeat('a', 64)))$$, '0');
select t.vaut('l''état est en mots simples', $$select (public.demandes_locataire((select jeton from jetons where nom = 'b')))->0->>'etat'$$, 'envoyee');

-- Le bailleur traite.
select t.connecter(t.id('alice'));
select t.vaut('le bailleur voit les demandes dans ses travaux', $$select count(*) from public.interventions where statut = 'demande'$$, '4');
update public.interventions set statut = 'a_faire' where titre = 'Radiateur froid';
select t.role('anon');
select t.vaut('une demande acceptée apparaît « acceptée » chez le locataire', $$select (public.demandes_locataire((select jeton from jetons where nom = 'b')))->0->>'etat'$$, 'acceptee');
select t.connecter(t.id('alice'));
select public.revoquer_acces_locataire(t.id('bail_a'));
select t.role('anon');
select t.vaut('un lien révoqué ne dépose plus rien', $$select (public.deposer_demande_locataire((select jeton from jetons where nom = 'a'), 'Encore un problème', null))->>'statut'$$, 'refuse');
