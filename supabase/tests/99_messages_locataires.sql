-- Messagerie avec les locataires : trace, destinataire, limite par jour, cloisonnement.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'A') returning id)
insert into t.ids select 'bail_a', public.creer_location(t.id('org_alice'), l.id, '{"nom":"Durand","email":"Durand@Exemple.test"}', jsonb_build_object('type', 'vide', 'date_debut', current_date - 20, 'loyer_cents', 60000)) from l;

insert into t.ids select 'm1', public.tracer_message_locataire(t.id('bail_a'), ' durand@exemple.test ', 'Visite du plombier', 'Bonjour, le plombier passera mardi matin.', true);
select t.vaut('le message est tracé, adresse normalisée', $$select destinataire || '/' || statut from public.messages_locataires where id = t.id('m1')$$, 'durand@exemple.test/envoye');
select public.tracer_message_locataire(t.id('bail_a'), 'durand@exemple.test', 'Essai', 'Message qui échoue', false);
select t.vaut('un échec est tracé aussi', $$select count(*) from public.messages_locataires where statut = 'echec'$$, '1');
select t.refuse('une adresse qui n''est pas celle d''un locataire de la location', $$select public.tracer_message_locataire(t.id('bail_a'), 'autre@exemple.test', 'Objet valable', 'Texte', true)$$, 'GF220');
select t.refuse('un objet trop court', $$select public.tracer_message_locataire(t.id('bail_a'), 'durand@exemple.test', 'ab', 'Texte', true)$$, 'GF220');
select t.refuse('un message vide', $$select public.tracer_message_locataire(t.id('bail_a'), 'durand@exemple.test', 'Objet valable', '   ', true)$$, 'GF220');
select t.refuse('un message de plus de 5 000 caractères', $$select public.tracer_message_locataire(t.id('bail_a'), 'durand@exemple.test', 'Objet valable', repeat('x', 5001), true)$$, 'GF220');
select t.refuse('une trace ne s''écrit pas directement', $$insert into public.messages_locataires (organisation_id, bail_id, destinataire, objet, corps, statut) values (t.id('org_alice'), t.id('bail_a'), 'durand@exemple.test', 'x', 'x', 'envoye')$$);
select t.refuse('ne se modifie pas', $$update public.messages_locataires set statut = 'envoye'$$);
select t.refuse('ne se supprime pas', $$delete from public.messages_locataires$$);

-- Limite de 20 par jour
select t.vaut('il reste 18 messages (2 déjà tracés)', $$select public.messages_restants(t.id('bail_a'))$$, '18');
select public.tracer_message_locataire(t.id('bail_a'), 'durand@exemple.test', 'Message ' || g, 'Texte', true) from generate_series(1, 18) g;
select t.vaut('plus aucun message ce jour-là', $$select public.messages_restants(t.id('bail_a'))$$, '0');

-- Cloisonnement
select t.connecter(t.id('bruno'));
select t.vaut('un autre compte ne voit aucun message d''Alice', $$select count(*) from public.messages_locataires$$, '0');
select t.refuse('ne trace rien chez Alice', $$select public.tracer_message_locataire(t.id('bail_a'), 'durand@exemple.test', 'Objet valable', 'Texte', true)$$, '42501');
select t.refuse('ne lit pas la limite d''Alice', $$select public.messages_restants(t.id('bail_a'))$$, '42501');
select t.connecter(t.id('denis'));
select t.vaut('le lecteur voit l''historique', $$select count(*) > 0 from public.messages_locataires$$, 'true');
select t.refuse('mais n''envoie pas', $$select public.tracer_message_locataire(t.id('bail_a'), 'durand@exemple.test', 'Objet valable', 'Texte', true)$$, '42501');
