-- Partage d'un document avec le locataire : seulement ce qui est partagé, seulement sa location.
create table t.memo (cle text primary key, v text);
grant all on t.memo to anon, authenticated;
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'A'), (t.id('org_alice'), 'B') returning id, designation)
insert into t.ids select 'lot_' || lower(designation), id from l;
insert into t.ids select 'bail_a', public.creer_location(t.id('org_alice'), t.id('lot_a'), '{"nom":"Durand"}', jsonb_build_object('type', 'vide', 'date_debut', current_date, 'loyer_cents', 60000));
insert into t.ids select 'bail_b', public.creer_location(t.id('org_alice'), t.id('lot_b'), '{"nom":"Petit"}', jsonb_build_object('type', 'vide', 'date_debut', current_date, 'loyer_cents', 50000));
insert into t.memo select 'jeton_a', public.creer_acces_locataire(t.id('bail_a'));
insert into t.memo select 'jeton_b', public.creer_acces_locataire(t.id('bail_b'));

-- Trois documents du bail A (partagé, non partagé, partagé puis retiré) et un du bail B partagé.
insert into t.ids select 'bail', public.ajouter_document(t.id('org_alice'), 'Bail.pdf', 'bail', t.id('bail_a'), null, 'JVBERi0xLjQK', repeat('a', 64), true);
insert into t.ids select 'interne', public.ajouter_document(t.id('org_alice'), 'Note interne.pdf', 'autre', t.id('bail_a'), null, 'JVBERi0xLjQK', repeat('b', 64));
insert into t.ids select 'retire', public.ajouter_document(t.id('org_alice'), 'EDL.pdf', 'etat_des_lieux', t.id('bail_a'), null, 'JVBERi0xLjQK', repeat('c', 64), true);
insert into t.ids select 'autre_bail', public.ajouter_document(t.id('org_alice'), 'Bail Petit.pdf', 'bail', t.id('bail_b'), null, 'JVBERi0xLjQK', repeat('d', 64), true);
insert into t.ids select 'general', public.ajouter_document(t.id('org_alice'), 'General.pdf', 'autre', null, null, 'JVBERi0xLjQK', repeat('e', 64));
select t.refuse('partager à la création un document sans location', $$select public.ajouter_document(t.id('org_alice'), 'x.pdf', 'autre', null, null, 'JVBERi0xLjQK', repeat('f', 64), true)$$, 'GF130');
select t.refuse('ni après coup', $$select public.partager_document(t.id('general'), true)$$, 'GF130');
select t.vaut('rien n''est partagé par défaut', $$select visible_locataire from public.documents where id = t.id('interne')$$, 'false');
select public.partager_document(t.id('retire'), false);

-- Ce que voit le locataire A : le bail partagé et l'état des lieux retiré en moins.
select t.role('anon');
select t.vaut('le locataire ne voit que ce qui est partagé, de sa location', $$select string_agg(d ->> 'nom', ',' order by d ->> 'nom') from jsonb_array_elements(public.espace_locataire((select v from t.memo where cle = 'jeton_a')) -> 'documents') d$$, 'Bail.pdf');
select t.vaut('il télécharge le bail partagé, intact', $$select (public.lire_document_locataire((select v from t.memo where cle = 'jeton_a'), t.id('bail')) ->> 'base64') = 'JVBERi0xLjQK'$$, 'true');
select t.vaut('pas un document non partagé, même avec son identifiant', $$select public.lire_document_locataire((select v from t.memo where cle = 'jeton_a'), t.id('interne')) is null$$, 'true');
select t.vaut('pas un partage retiré', $$select public.lire_document_locataire((select v from t.memo where cle = 'jeton_a'), t.id('retire')) is null$$, 'true');
select t.vaut('pas le document partagé d''une autre location', $$select public.lire_document_locataire((select v from t.memo where cle = 'jeton_a'), t.id('autre_bail')) is null$$, 'true');
select t.vaut('pas un document général', $$select public.lire_document_locataire((select v from t.memo where cle = 'jeton_a'), t.id('general')) is null$$, 'true');
select t.vaut('un lien tronqué ou inventé ne mène à rien', $$select public.lire_document_locataire(repeat('x', 60), t.id('bail')) is null and public.lire_document_locataire('court', t.id('bail')) is null$$, 'true');
select t.vaut('le locataire B ne voit que le sien', $$select string_agg(d ->> 'nom', ',') from jsonb_array_elements(public.espace_locataire((select v from t.memo where cle = 'jeton_b')) -> 'documents') d$$, 'Bail Petit.pdf');
select t.refuse('un visiteur ne lit pas la table', $$select * from public.documents$$);
select t.refuse('ni ne partage', $$select public.partager_document(t.id('interne'), true)$$, '42501');

-- Partager et retirer : immédiat, et tracé.
select t.connecter(t.id('alice'));
select public.partager_document(t.id('interne'), true);
select t.role('anon');
select t.vaut('un partage est visible aussitôt', $$select count(*) from jsonb_array_elements(public.espace_locataire((select v from t.memo where cle = 'jeton_a')) -> 'documents')$$, '2');
select t.connecter(t.id('alice'));
select public.partager_document(t.id('interne'), false);
select public.partager_document(t.id('bail'), false);
select t.role('anon');
select t.vaut('un retrait aussi', $$select count(*) from jsonb_array_elements(public.espace_locataire((select v from t.memo where cle = 'jeton_a')) -> 'documents')$$, '0');
select t.connecter(t.id('alice'));
select t.vaut('les changements de partage sont tracés', $$select count(*) >= 4 from public.journal_audit where entite = 'documents' and action = 'modification'$$, 'true');
select public.partager_document(t.id('bail'), true);

-- Lien révoqué : plus rien.
select public.revoquer_acces_locataire(t.id('bail_a'));
select t.role('anon');
select t.vaut('un lien révoqué ne donne plus aucun document', $$select public.lire_document_locataire((select v from t.memo where cle = 'jeton_a'), t.id('bail')) is null and public.espace_locataire((select v from t.memo where cle = 'jeton_a')) is null$$, 'true');

-- Rôles.
select t.connecter(t.id('bruno'));
select t.refuse('un autre compte ne partage pas les documents d''Alice', $$select public.partager_document(t.id('bail'), false)$$, '42501');
select t.connecter(t.id('denis'));
select t.refuse('le lecteur non plus', $$select public.partager_document(t.id('bail'), false)$$, '42501');
