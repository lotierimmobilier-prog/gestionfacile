-- Liaison Signabail / Constatio : réception d'un bail signé ou d'un état des lieux, rattachement, journal.
create or replace function t.recoit(p_id text, p_source text, p_type text, p_email text, p_compte text, p_adresse text, p_cp text, p_noms text, p_base64 text default 'JVBERi0xLjQK') returns text
language sql as $$
  select public.recevoir_document_liaison(p_id, p_source, p_type, p_email, p_compte, 'Document ' || p_id || '.pdf', p_adresse, p_cp,
    (select coalesce(jsonb_agg(jsonb_build_object('nom', n)), '[]'::jsonb) from unnest(string_to_array(p_noms, ',')) n), p_base64, repeat('a', 64))::text
$$;
grant execute on function t.recoit(text, text, text, text, text, text, text, text, text) to public;
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation, adresse, code_postal, ville) values
  (t.id('org_alice'), 'Lilas', '12 rue des Lilas', '69003', 'Lyon'), (t.id('org_alice'), 'Foch', '5 avenue Foch', '75008', 'Paris'),
  (t.id('org_alice'), 'Sans bail', '8 impasse du Pont', '34500', 'Béziers') returning id, designation)
insert into t.ids select 'lot_' || lower(replace(designation, ' ', '_')), id from l;
insert into t.ids select 'bail_lilas', public.creer_location(t.id('org_alice'), t.id('lot_lilas'), '{"nom":"Durand"}', jsonb_build_object('type', 'vide', 'date_debut', current_date, 'loyer_cents', 60000));
insert into t.ids select 'bail_foch', public.creer_location(t.id('org_alice'), t.id('lot_foch'), '{"nom":"Martin"}', jsonb_build_object('type', 'vide', 'date_debut', current_date, 'loyer_cents', 70000));


select t.role('service_role');
select t.vaut('sans accord du titulaire, rien n''est reçu', $$select (t.recoit('m0', 'signabail', 'bail.signe', 'alice@exemple.test', 'ws-1', '12 rue des Lilas', '69003', 'Durand'))::jsonb ->> 'statut'$$, 'inconnu');
select t.vaut('et rien n''est gardé', $$select count(*) from public.documents$$, '0');
select t.connecter(t.id('bruno'));
select t.refuse('un autre compte ne règle pas la liaison d''Alice', $$select public.regler_liaison(t.id('org_alice'), true, true, true)$$, '42501');
select t.connecter(t.id('denis'));
select t.refuse('le lecteur non plus', $$select public.regler_liaison(t.id('org_alice'), true, true, true)$$, '42501');
select t.connecter(t.id('alice'));
-- Relier : le titulaire demande un code, la source le présente avec l'identifiant de son compte.
select set_config('t.code', public.creer_code_liaison(t.id('org_alice'), 'signabail'), false);
select t.role('service_role');
select t.vaut('un mauvais code ne relie rien', $$select (public.relier_compte_liaison('signabail', 'ZZZZZ-ZZZZZ', 'ws-1')) ->> 'statut'$$, 'refuse');
select t.vaut('le code d''une autre source ne sert pas', $$select (public.relier_compte_liaison('constatio', current_setting('t.code'), 'ws-1')) ->> 'statut'$$, 'refuse');
select t.vaut('le bon code relie le compte', $$select (public.relier_compte_liaison('signabail', current_setting('t.code'), 'ws-1')) ->> 'statut'$$, 'ok');
select t.vaut('un code ne sert qu''une fois', $$select (public.relier_compte_liaison('signabail', current_setting('t.code'), 'ws-2')) ->> 'statut'$$, 'refuse');
select t.vaut('le compte est relié et la réception activée', $$select o.signabail_compte_id || '/' || r.signabail_actif from public.organisations o join public.reglages_liaison r on r.organisation_id = o.id where o.id = t.id('org_alice')$$, 'ws-1/true');
select t.vaut('le code est stocké haché', $$select count(*) from public.liaison_codes where code_hash = current_setting('t.code')$$, '0');

-- Un bail signé : retrouvé par l'adresse du titulaire, rattaché au logement puis à la location par le nom du locataire.
select t.vaut('le bail arrive, rattaché à la location', $$select (t.recoit('m1', 'signabail', 'bail.signe', 'alice@exemple.test', 'ws-1', '12, Rue des LILAS', '69003', 'Durand'))::jsonb ->> 'rattache_a'$$, 'location');
select t.vaut('rangé comme bail, non partagé par défaut', $$select categorie || '/' || visible_locataire || '/' || (bail_id = t.id('bail_lilas')) || '/' || (lot_id = t.id('lot_lilas')) from public.documents where nom = 'Document m1.pdf'$$, 'bail/false/true/true');
select t.vaut('le compte Signabail est relié', $$select signabail_compte_id from public.organisations where id = t.id('org_alice')$$, 'ws-1');
select t.vaut('le journal garde l''arrivée', $$select statut || '/' || source || '/' || type from public.liaison_documents where message_id = 'm1'$$, 'recu/signabail/bail.signe');
select t.vaut('le même message ne se reçoit pas deux fois', $$select (t.recoit('m1', 'signabail', 'bail.signe', 'alice@exemple.test', 'ws-1', '12 rue des Lilas', '69003', 'Durand'))::jsonb ->> 'statut'$$, 'deja');
select t.vaut('un seul document en base', $$select count(*) from public.documents$$, '1');
select t.vaut('le compte relié suffit, même si l''adresse e-mail a changé', $$select (t.recoit('m2', 'signabail', 'bail.signe', 'autre@exemple.test', 'ws-1', '12 rue des Lilas', '69003', 'Durand'))::jsonb ->> 'statut'$$, 'recu');
select t.vaut('un compte et une adresse inconnus : personne n''attend ce bail', $$select (t.recoit('m3', 'signabail', 'bail.signe', 'inconnu@exemple.test', 'ws-9', '12 rue des Lilas', '69003', 'Durand'))::jsonb ->> 'statut'$$, 'inconnu');
select t.vaut('l''adresse d''un autre compte ne détourne pas le compte relié à Alice', $$select organisation_id = t.id('org_alice') from public.liaison_documents where message_id = 'm2'$$, 'true');

-- Rattachement : un nom qui ne correspond pas, une adresse ambiguë, une adresse inconnue.
select t.vaut('un bail neuf dont le locataire n''est pas connu se range au logement', $$select (t.recoit('m4', 'signabail', 'bail.signe', 'alice@exemple.test', 'ws-1', '12 rue des Lilas', '69003', 'Nouveau'))::jsonb ->> 'rattache_a'$$, 'logement');
select t.vaut('un logement sans location : rattaché au logement', $$select (t.recoit('m5', 'signabail', 'bail.signe', 'alice@exemple.test', 'ws-1', '8 impasse du Pont', '34500', 'Petit'))::jsonb ->> 'rattache_a'$$, 'logement');
select t.vaut('une adresse inconnue : document général', $$select (t.recoit('m6', 'signabail', 'bail.signe', 'alice@exemple.test', 'ws-1', '99 rue Inconnue', '00000', 'Petit'))::jsonb ->> 'rattache_a'$$, 'aucun');
select t.vaut('un code postal différent : pas le même logement', $$select (t.recoit('m7', 'signabail', 'bail.signe', 'alice@exemple.test', 'ws-1', '12 rue des Lilas', '75001', 'Durand'))::jsonb ->> 'rattache_a'$$, 'aucun');
select t.connecter(t.id('alice'));
insert into public.lots (organisation_id, designation, adresse, code_postal, ville) values (t.id('org_alice'), 'Lilas bis', '12 Rue des Lilas', '69003', 'Lyon');
select t.role('service_role');
select t.vaut('deux logements à la même adresse : on ne devine pas', $$select (t.recoit('m8', 'signabail', 'bail.signe', 'alice@exemple.test', 'ws-1', '12 rue des Lilas', '69003', 'Durand'))::jsonb ->> 'rattache_a'$$, 'aucun');
select t.connecter(t.id('alice'));
delete from public.lots where designation = 'Lilas bis';

-- Constatio : activé à part ; un état des lieux se rattache au locataire en place, même si le nom diffère.
select t.role('service_role');
select t.vaut('Constatio désactivé : rien n''est reçu', $$select (t.recoit('e0', 'constatio', 'edl.termine', 'alice@exemple.test', 'org-c-1', '5 avenue Foch', '75008', 'Martin'))::jsonb ->> 'statut'$$, 'inconnu');
select t.connecter(t.id('alice'));
select set_config('t.code', public.creer_code_liaison(t.id('org_alice'), 'constatio'), false);
select t.role('service_role');
select t.vaut('Constatio relié avec son code', $$select (public.relier_compte_liaison('constatio', current_setting('t.code'), 'org-c-1')) ->> 'statut'$$, 'ok');
select t.vaut('l''état des lieux arrive, rattaché à la location', $$select (t.recoit('e1', 'constatio', 'edl.termine', 'alice@exemple.test', 'org-c-1', '5 avenue Foch', '75008', 'Martin'))::jsonb ->> 'rattache_a'$$, 'location');
select t.vaut('rangé comme état des lieux', $$select categorie from public.documents where nom = 'Document e1.pdf'$$, 'etat_des_lieux');
select t.vaut('le compte Constatio est relié', $$select constatio_organisation_id from public.organisations where id = t.id('org_alice')$$, 'org-c-1');
select t.vaut('un état des lieux se rattache au seul locataire en place', $$select (t.recoit('e2', 'constatio', 'edl.termine', 'alice@exemple.test', 'org-c-1', '5 avenue Foch', '75008', 'Orthographe Différente'))::jsonb ->> 'rattache_a'$$, 'location');
select t.vaut('un identifiant de message n''est pas partagé entre les deux sources', $$select (t.recoit('m1', 'constatio', 'edl.termine', 'alice@exemple.test', 'org-c-1', '5 avenue Foch', '75008', 'Martin'))::jsonb ->> 'statut'$$, 'recu');

-- Partage automatique : seulement si le titulaire l'a demandé, et seulement avec une location.
select t.connecter(t.id('alice'));
select public.regler_liaison(t.id('org_alice'), true, true, true);
select t.role('service_role');
select t.vaut('partage automatique : le bail de la location est partagé', $$select (t.recoit('p1', 'signabail', 'bail.signe', 'alice@exemple.test', 'ws-1', '5 avenue Foch', '75008', 'Martin'))::jsonb ->> 'statut'$$, 'recu');
select t.vaut('visible pour le locataire', $$select visible_locataire from public.documents where nom = 'Document p1.pdf'$$, 'true');
select t.vaut('mais pas un document rattaché au seul logement', $$select (t.recoit('p2', 'signabail', 'bail.signe', 'alice@exemple.test', 'ws-1', '8 impasse du Pont', '34500', 'Petit'))::jsonb ->> 'statut'$$, 'recu');
select t.vaut('(non partagé)', $$select visible_locataire from public.documents where nom = 'Document p2.pdf'$$, 'false');

-- Refus : fichier qui n'est pas un PDF, contrôle de l'application, espace plein.
select t.vaut('un fichier qui n''est pas un PDF est refusé et journalisé', $$select (t.recoit('r1', 'signabail', 'bail.signe', 'alice@exemple.test', 'ws-1', '12 rue des Lilas', '69003', 'Durand', encode('bonjour'::bytea, 'base64')))::jsonb ->> 'statut'$$, 'refuse');
select t.vaut('avec son motif', $$select motif from public.liaison_documents where message_id = 'r1'$$, 'Seuls les fichiers PDF sont acceptés.');
select t.vaut('aucun document n''est créé', $$select count(*) from public.documents where nom = 'Document r1.pdf'$$, '0');
select t.vaut('le refus décidé par l''application est journalisé tel quel', $$select (public.recevoir_document_liaison('r2', 'signabail', 'bail.signe', 'alice@exemple.test', 'ws-1', 'Piege.pdf', '12 rue des Lilas', '69003', '[]', 'JVBERi0xLjQK', repeat('a', 64), 'Ce PDF contient du contenu actif.'))::jsonb ->> 'statut'$$, 'refuse');
update public.plans set stockage_max_octets = 40 where code = 'plus';
select t.vaut('espace plein : refusé, avec le motif de l''offre', $$select (t.recoit('r3', 'signabail', 'bail.signe', 'alice@exemple.test', 'ws-1', '12 rue des Lilas', '69003', 'Durand'))::jsonb ->> 'motif' like 'Votre espace de documents est plein%'$$, 'true');
update public.plans set stockage_max_octets = 104857600 where code = 'plus';
select t.vaut('un refus est définitif : le même message ne revient pas', $$select (t.recoit('r3', 'signabail', 'bail.signe', 'alice@exemple.test', 'ws-1', '12 rue des Lilas', '69003', 'Durand'))::jsonb ->> 'statut'$$, 'deja');
select t.refuse('un message mal formé', $$select t.recoit('x', 'inconnue', 'bail.signe', 'a@b.fr', 'c', 'adr', '1', 'n')$$, 'GF140');
select t.refuse('un type inconnu', $$select t.recoit('x', 'signabail', 'film', 'a@b.fr', 'c', 'adr', '1', 'n')$$, 'GF140');

-- Droits et cloisonnement.
select t.connecter(t.id('alice'));
select t.refuse('un utilisateur ne peut pas se servir de la réception', $$select public.recevoir_document_liaison('z', 'signabail', 'bail.signe', 'alice@exemple.test', 'ws-1', 'x.pdf', 'a', '1', '[]', 'JVBERi0xLjQK', repeat('a', 64))$$, '42501');
select t.vaut('le titulaire voit son journal', $$select count(*) > 5 from public.liaison_documents$$, 'true');
select t.vaut('et le document reçu est dans ses documents', $$select count(*) > 3 from public.documents where categorie in ('bail', 'etat_des_lieux')$$, 'true');
select t.connecter(t.id('bruno'));
select t.vaut('un autre compte ne voit ni journal ni réglages', $$select (select count(*) from public.liaison_documents) + (select count(*) from public.reglages_liaison)$$, '0');
select t.connecter(t.id('denis'));
select t.vaut('le lecteur consulte le journal', $$select count(*) > 5 from public.liaison_documents$$, 'true');

-- Liaison authentifiée : droits, conflit, expiration, déliaison.
select t.connecter(t.id('bruno'));
select t.refuse('un autre compte ne demande pas de code pour Alice', $$select public.creer_code_liaison(t.id('org_alice'), 'signabail')$$, '42501');
select t.connecter(t.id('denis'));
select t.refuse('le lecteur non plus', $$select public.creer_code_liaison(t.id('org_alice'), 'signabail')$$, '42501');
select t.connecter(t.id('bruno'));
select t.vaut('le code a le format attendu', $$select public.creer_code_liaison(t.id('org_bruno'), 'signabail') ~ '^[2-9B-Z]{5}-[2-9B-Z]{5}$'$$, 'true');
select set_config('t.code_b', public.creer_code_liaison(t.id('org_bruno'), 'signabail'), false);
select t.role('service_role');
select t.vaut('un compte de la source déjà relié à un autre compte : conflit', $$select (public.relier_compte_liaison('signabail', current_setting('t.code_b'), 'ws-1')) ->> 'statut'$$, 'conflit');
insert into public.liaison_codes (organisation_id, source, code_hash, expire_le)
  values (t.id('org_bruno'), 'signabail', encode(sha256(convert_to('ABCDEFGHJK', 'UTF8')), 'hex'), now() - interval '1 minute');
select t.vaut('un code expiré est refusé', $$select (public.relier_compte_liaison('signabail', 'ABCDE-FGHJK', 'ws-bruno')) ->> 'statut'$$, 'refuse');
select t.connecter(t.id('alice'));
select public.delier_liaison(t.id('org_alice'), 'signabail');
select t.role('service_role');
select t.vaut('après déliaison, les messages ne sont plus reçus', $$select (t.recoit('z1', 'signabail', 'bail.signe', 'alice@exemple.test', 'ws-1', '12 rue des Lilas', '69003', 'Durand'))::jsonb ->> 'statut'$$, 'inconnu');
select t.vaut('le compte de la source est oublié', $$select (signabail_compte_id is null)::text from public.organisations where id = t.id('org_alice')$$, 'true');
select t.vaut('les documents déjà reçus restent', $$select (count(*) > 0)::text from public.documents$$, 'true');
select t.connecter(t.id('bruno'));
select t.refuse('un autre compte ne délie pas Alice', $$select public.delier_liaison(t.id('org_alice'), 'constatio')$$, '42501');
