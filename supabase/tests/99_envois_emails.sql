-- Envois par e-mail : chaque tentative laisse une trace, cloisonnée par compte.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'A') returning id)
insert into t.ids select 'bail_a', public.creer_location(t.id('org_alice'), l.id, '{"nom":"Durand"}', jsonb_build_object('type', 'vide', 'date_debut', current_date - 20, 'loyer_cents', 60000)) from l;
insert into t.ids select 'ech', id from public.echeances where bail_id = t.id('bail_a') order by periode_debut limit 1;
insert into t.ids select 'rel', public.enregistrer_relance(t.id('bail_a'));

insert into t.ids select 'envoi', public.tracer_envoi(t.id('bail_a'), 'quittance', t.id('ech'), ' Camille@Exemple.test ', 'Votre quittance', true);
select t.vaut('l''envoi est tracé, adresse normalisée', $$select destinataire || '/' || statut from public.envois_emails where id = t.id('envoi')$$, 'camille@exemple.test/envoye');
select public.tracer_envoi(t.id('bail_a'), 'relance', t.id('rel'), 'camille@exemple.test', 'Rappel de loyer', false);
select t.vaut('un échec est tracé aussi', $$select count(*) from public.envois_emails where statut = 'echec'$$, '1');
select t.refuse('une adresse mal formée', $$select public.tracer_envoi(t.id('bail_a'), 'quittance', t.id('ech'), 'camille', 'x', true)$$, 'GF090');
select t.refuse('un document d''une autre nature', $$select public.tracer_envoi(t.id('bail_a'), 'relance', t.id('ech'), 'a@b.fr', 'x', true)$$, 'GF090');
select t.refuse('une trace ne s''écrit pas directement', $$insert into public.envois_emails (organisation_id, bail_id, nature, reference_id, destinataire, objet, statut) values (t.id('org_alice'), t.id('bail_a'), 'quittance', t.id('ech'), 'a@b.fr', 'x', 'envoye')$$);
select t.refuse('ne se modifie pas', $$update public.envois_emails set statut = 'envoye'$$);
select t.refuse('ne se supprime pas', $$delete from public.envois_emails$$);

select t.connecter(t.id('bruno'));
select t.vaut('un autre compte ne voit aucun envoi', $$select count(*) from public.envois_emails$$, '0');
select t.refuse('ni n''en trace chez Alice', $$select public.tracer_envoi(t.id('bail_a'), 'quittance', t.id('ech'), 'a@b.fr', 'x', true)$$, '42501');
select t.connecter(t.id('denis'));
select t.vaut('le lecteur voit les envois', $$select count(*) from public.envois_emails$$, '2');
select t.refuse('mais n''envoie pas', $$select public.tracer_envoi(t.id('bail_a'), 'quittance', t.id('ech'), 'a@b.fr', 'x', true)$$, '42501');
select t.vaut('le lecteur n''a pas le droit d''envoyer', $$select public.peut_gerer_bail(t.id('bail_a'))$$, 'false');
select t.connecter(t.id('alice'));
select t.vaut('la gestionnaire du compte, si', $$select public.peut_gerer_bail(t.id('bail_a'))$$, 'true');
select t.vaut('un bail inconnu : non', $$select public.peut_gerer_bail(gen_random_uuid())$$, 'false');
