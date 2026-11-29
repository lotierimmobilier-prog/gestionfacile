-- Carnet d'adresses et travaux : cloisonnement, droits, cohérence logement / location / contact.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'A'), (t.id('org_alice'), 'B') returning id, designation)
insert into t.ids select 'lot_' || lower(designation), id from l;
insert into t.ids select 'bail_a', public.creer_location(t.id('org_alice'), t.id('lot_a'), '{"nom":"Durand"}', jsonb_build_object('type', 'vide', 'date_debut', current_date - 20, 'loyer_cents', 60000));
select t.connecter(t.id('bruno'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_bruno'), 'Z') returning id) insert into t.ids select 'lot_z', id from l;

-- Carnet
select t.connecter(t.id('alice'));
with c as (insert into public.contacts (organisation_id, nom, categorie, telephone, email) values (t.id('org_alice'), 'Plomberie Martin', 'prestataire', '04 72 00 00 00', 'martin@exemple.test') returning id) insert into t.ids select 'plombier', id from c;
select t.refuse('une adresse e-mail mal formée', $$insert into public.contacts (organisation_id, nom, email) values (t.id('org_alice'), 'X', 'pas-un-mail')$$);
select t.refuse('une catégorie inconnue', $$insert into public.contacts (organisation_id, nom, categorie) values (t.id('org_alice'), 'X', 'ami')$$);
select t.refuse('un nom vide', $$insert into public.contacts (organisation_id, nom) values (t.id('org_alice'), '  ')$$);
select t.connecter(t.id('bruno'));
select t.vaut('un autre compte ne voit pas le carnet', $$select count(*) from public.contacts$$, '0');
select t.refuse('ni n''écrit dans celui d''Alice', $$insert into public.contacts (organisation_id, nom) values (t.id('org_alice'), 'Intrus')$$);
select t.connecter(t.id('denis'));
select t.vaut('le lecteur voit le carnet', $$select count(*) from public.contacts$$, '1');
select t.refuse('mais ne l''écrit pas', $$insert into public.contacts (organisation_id, nom) values (t.id('org_alice'), 'Lecteur')$$);

-- Interventions
select t.connecter(t.id('alice'));
with c as (insert into public.interventions (organisation_id, lot_id, bail_id, contact_id, titre, nature, cout_cents) values (t.id('org_alice'), t.id('lot_a'), t.id('bail_a'), t.id('plombier'), 'Fuite sous l''évier', 'reparation', 18000) returning id) insert into t.ids select 'interv', id from c;
select t.vaut('une intervention se crée, à faire par défaut', $$select statut from public.interventions where id = t.id('interv')$$, 'a_faire');
select t.refuse('un logement d''un autre compte', $$insert into public.interventions (organisation_id, lot_id, titre) values (t.id('org_alice'), t.id('lot_z'), 'X')$$, 'GF160');
select t.refuse('une location qui n''est pas celle de ce logement', $$insert into public.interventions (organisation_id, lot_id, bail_id, titre) values (t.id('org_alice'), t.id('lot_b'), t.id('bail_a'), 'X')$$, 'GF160');
select t.refuse('un contact qui n''existe pas dans le compte', $$insert into public.interventions (organisation_id, lot_id, contact_id, titre) values (t.id('org_alice'), t.id('lot_a'), gen_random_uuid(), 'X')$$);
select t.refuse('un coût négatif', $$insert into public.interventions (organisation_id, lot_id, titre, cout_cents) values (t.id('org_alice'), t.id('lot_a'), 'X', -1)$$);
select t.refuse('un état inconnu', $$update public.interventions set statut = 'fini' where id = t.id('interv')$$);
update public.interventions set statut = 'termine' where id = t.id('interv');
select t.vaut('terminée sans date : la date du jour est posée', $$select (date_realisee = current_date)::text from public.interventions where id = t.id('interv')$$, 'true');
select t.connecter(t.id('bruno'));
select t.vaut('un autre compte ne voit aucune intervention', $$select count(*) from public.interventions$$, '0');
select t.lignes('et ne peut rien modifier', $$update public.interventions set statut = 'annule'$$, 0);
select t.connecter(t.id('denis'));
select t.vaut('le lecteur voit les interventions', $$select count(*) from public.interventions$$, '1');
select t.lignes('mais ne les modifie pas', $$update public.interventions set statut = 'annule'$$, 0);

-- Documents rattachés
select t.role('service_role');
with c as (insert into public.documents (organisation_id, categorie, nom, taille_octets, empreinte) values (t.id('org_alice'), 'facture', 'Facture plombier.pdf', 1000, repeat('a', 64)) returning id) insert into t.ids select 'doc', id from c;
select t.connecter(t.id('alice'));
select public.rattacher_document_intervention(t.id('doc'), t.id('interv'));
select t.vaut('le document est rattaché, et au logement de l''intervention', $$select (intervention_id = t.id('interv'))::text || '/' || (lot_id = t.id('lot_a'))::text from public.documents where id = t.id('doc')$$, 'true/true');
select t.connecter(t.id('bruno'));
select t.refuse('un autre compte ne rattache pas chez Alice', $$select public.rattacher_document_intervention(t.id('doc'), t.id('interv'))$$, '42501');
select t.connecter(t.id('denis'));
select t.refuse('le lecteur non plus', $$select public.rattacher_document_intervention(t.id('doc'), t.id('interv'))$$, '42501');
select t.connecter(t.id('alice'));
delete from public.interventions where id = t.id('interv');
select t.vaut('supprimer l''intervention garde le document', $$select (count(*) = 1 and bool_and(intervention_id is null))::text from public.documents where id = t.id('doc')$$, 'true');
