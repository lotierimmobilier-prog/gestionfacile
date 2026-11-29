-- Notification du locataire au partage d'un document : trace, sélection du passage de nuit, cloisonnement.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'A'), (t.id('org_alice'), 'B') returning id, designation)
insert into t.ids select 'lot_' || lower(designation), id from l;
insert into t.ids select 'bail_a', public.creer_location(t.id('org_alice'), t.id('lot_a'), '{"nom":"Durand","email":"durand@exemple.test"}', jsonb_build_object('type', 'vide', 'date_debut', current_date - 20, 'loyer_cents', 60000));
insert into t.ids select 'bail_b', public.creer_location(t.id('org_alice'), t.id('lot_b'), '{"nom":"Sansmail"}', jsonb_build_object('type', 'vide', 'date_debut', current_date - 20, 'loyer_cents', 50000));
select t.role('service_role');
with d as (insert into public.documents (organisation_id, bail_id, categorie, nom, taille_octets, empreinte, visible_locataire) values
  (t.id('org_alice'), t.id('bail_a'), 'bail', 'Bail signé.pdf', 1000, repeat('a', 64), true),
  (t.id('org_alice'), t.id('bail_a'), 'assurance', 'Assurance.pdf', 1000, repeat('b', 64), false),
  (t.id('org_alice'), t.id('bail_b'), 'bail', 'Bail sans mail.pdf', 1000, repeat('c', 64), true),
  (t.id('org_alice'), t.id('bail_a'), 'diagnostic', 'Vieux diagnostic.pdf', 1000, repeat('d', 64), true) returning id, nom)
insert into t.ids select case nom when 'Bail signé.pdf' then 'doc_bail' when 'Assurance.pdf' then 'doc_assurance' when 'Bail sans mail.pdf' then 'doc_sansmail' else 'doc_vieux' end, id from d;
update public.documents set created_at = now() - interval '30 days' where id = t.id('doc_vieux');

select t.vaut('seul un document partagé, récent, avec un locataire joignable est à annoncer', $$select string_agg(d.nom, ',') from public.documents_a_notifier() n join public.documents d on d.id = n.document_id$$, 'Bail signé.pdf');

-- Le bailleur partage puis le serveur trace l'envoi.
select t.connecter(t.id('alice'));
select public.tracer_envoi(t.id('bail_a'), 'document', t.id('doc_bail'), 'Durand@Exemple.test', 'Un document vous attend', true);
select t.vaut('l''annonce est tracée', $$select nature || '/' || statut || '/' || destinataire from public.envois_emails where reference_id = t.id('doc_bail')$$, 'document/envoye/durand@exemple.test');
select t.role('service_role');
select t.vaut('un document annoncé ne l''est plus', $$select count(*) from public.documents_a_notifier()$$, '0');

-- Un échec est retenté, trois fois au plus.
select t.connecter(t.id('alice'));
select t.refuse('un document non partagé ne s''annonce pas', $$select public.tracer_envoi(t.id('bail_a'), 'document', t.id('doc_assurance'), 'a@b.fr', 'x', true)$$, 'GF090');
select t.role('service_role');
update public.documents set visible_locataire = true where id = t.id('doc_assurance');
select t.vaut('un nouveau document partagé est à annoncer', $$select count(*) from public.documents_a_notifier()$$, '1');
select t.connecter(t.id('alice'));
select public.tracer_envoi(t.id('bail_a'), 'document', t.id('doc_assurance'), 'durand@exemple.test', 'x', false);
select public.tracer_envoi(t.id('bail_a'), 'document', t.id('doc_assurance'), 'durand@exemple.test', 'x', false);
select t.role('service_role');
select t.vaut('après deux échecs, il est encore retenté', $$select count(*) from public.documents_a_notifier()$$, '1');
select t.connecter(t.id('alice'));
select public.tracer_envoi(t.id('bail_a'), 'document', t.id('doc_assurance'), 'durand@exemple.test', 'x', false);
select t.role('service_role');
select t.vaut('après trois échecs, on arrête', $$select count(*) from public.documents_a_notifier()$$, '0');

-- Garde-fous.
select t.connecter(t.id('alice'));
select t.refuse('un document d''une autre location', $$select public.tracer_envoi(t.id('bail_a'), 'document', t.id('doc_sansmail'), 'a@b.fr', 'x', true)$$, 'GF090');
select t.refuse('une adresse mal formée', $$select public.tracer_envoi(t.id('bail_a'), 'document', t.id('doc_bail'), 'durand', 'x', true)$$, 'GF090');
select t.connecter(t.id('bruno'));
select t.refuse('un autre compte ne trace rien chez Alice', $$select public.tracer_envoi(t.id('bail_a'), 'document', t.id('doc_bail'), 'a@b.fr', 'x', true)$$, '42501');
select t.refuse('et ne lit pas la liste du passage de nuit', $$select * from public.documents_a_notifier()$$, '42501');
