-- Espace de documents : PDF légers, espace limité par offre, contenu inaccessible hors fonction.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'A') returning id)
insert into t.ids select 'lot_a', id from l;
insert into t.ids select 'bail_a', public.creer_location(t.id('org_alice'), t.id('lot_a'), '{"nom":"Durand"}', jsonb_build_object('type', 'vide', 'date_debut', current_date, 'loyer_cents', 60000));

-- Un PDF minimal (en-tête %PDF-) : « JVBERi0x » est « %PDF-1 » en base64.
select t.vaut('les offres ont leur espace', $$select string_agg(code || ':' || (stockage_max_octets / 1048576), ',' order by ordre) from public.plans$$, 'gratuit:10,plus:100,pro:500');
insert into t.ids select 'doc', public.ajouter_document(t.id('org_alice'), ' Bail Durand.pdf ', 'bail', t.id('bail_a'), t.id('lot_a'), 'JVBERi0xLjQKJSVFT0YK', repeat('a', 64));
select t.vaut('le document est rangé avec sa taille', $$select nom || '/' || categorie || '/' || taille_octets from public.documents where id = t.id('doc')$$, 'Bail Durand.pdf/bail/15');
select t.vaut('l''espace utilisé est compté', $$select utilise_octets || '/' || (max_octets / 1048576) from public.stockage_documents where organisation_id = t.id('org_alice')$$, '15/10');
select t.refuse('le contenu ne se lit pas directement', $$select contenu from public.documents_contenus$$);
select t.vaut('mais se lit par la fonction, intact', $$select (public.lire_document(t.id('doc')) ->> 'base64') = 'JVBERi0xLjQKJSVFT0YK'$$, 'true');
select t.refuse('une écriture directe est refusée', $$insert into public.documents (organisation_id, categorie, nom, taille_octets, empreinte) values (t.id('org_alice'), 'autre', 'x.pdf', 1, repeat('a', 64))$$);

select t.refuse('un fichier qui n''est pas un PDF', $$select public.ajouter_document(t.id('org_alice'), 'x.pdf', 'autre', null, null, encode('bonjour'::bytea, 'base64'), repeat('b', 64))$$, 'GF130');
select t.refuse('un fichier vide', $$select public.ajouter_document(t.id('org_alice'), 'x.pdf', 'autre', null, null, '', repeat('b', 64))$$, 'GF130');
select t.refuse('un fichier illisible', $$select public.ajouter_document(t.id('org_alice'), 'x.pdf', 'autre', null, null, '@@@@', repeat('b', 64))$$, 'GF130');
select t.refuse('un type de document inconnu', $$select public.ajouter_document(t.id('org_alice'), 'x.pdf', 'film', null, null, 'JVBERi0xLjQK', repeat('b', 64))$$, 'GF130');
select t.refuse('un nom vide', $$select public.ajouter_document(t.id('org_alice'), '  ', 'autre', null, null, 'JVBERi0xLjQK', repeat('b', 64))$$, 'GF130');
select t.refuse('une empreinte invalide', $$select public.ajouter_document(t.id('org_alice'), 'x.pdf', 'autre', null, null, 'JVBERi0xLjQK', 'x')$$, 'GF130');
select t.refuse('plus de 2 Mo', $$select public.ajouter_document(t.id('org_alice'), 'gros.pdf', 'autre', null, null, encode('%PDF-'::bytea || decode(repeat('41', 2097152), 'hex'), 'base64'), repeat('c', 64))$$, 'GF130');
select t.vaut('2 Mo pile passent', $$select (public.ajouter_document(t.id('org_alice'), 'limite.pdf', 'autre', null, null, encode('%PDF-'::bytea || decode(repeat('41', 2097152 - 5), 'hex'), 'base64'), repeat('d', 64))) is not null$$, 'true');
select t.vaut('l''espace utilisé suit', $$select utilise_octets from public.stockage_documents where organisation_id = t.id('org_alice')$$, '2097167');

-- L'espace de l'offre est une limite ferme.
select t.refuse('au-delà de l''espace de l''offre', $$select public.ajouter_document(t.id('org_alice'), 'a.pdf', 'autre', null, null, encode('%PDF-'::bytea || decode(repeat('41', 2097152 - 5), 'hex'), 'base64'), repeat('e', 64)),
  public.ajouter_document(t.id('org_alice'), 'b.pdf', 'autre', null, null, encode('%PDF-'::bytea || decode(repeat('42', 2097152 - 5), 'hex'), 'base64'), repeat('f', 64)),
  public.ajouter_document(t.id('org_alice'), 'c.pdf', 'autre', null, null, encode('%PDF-'::bytea || decode(repeat('43', 2097152 - 5), 'hex'), 'base64'), repeat('1', 64)),
  public.ajouter_document(t.id('org_alice'), 'd.pdf', 'autre', null, null, encode('%PDF-'::bytea || decode(repeat('44', 2097152 - 5), 'hex'), 'base64'), repeat('2', 64)),
  public.ajouter_document(t.id('org_alice'), 'e.pdf', 'autre', null, null, encode('%PDF-'::bytea || decode(repeat('45', 2097152 - 5), 'hex'), 'base64'), repeat('3', 64))$$, 'GF130');
select t.role('service_role');
update public.plans set stockage_max_octets = 3000000 where code = 'gratuit';
select t.connecter(t.id('alice'));
select t.refuse('l''administration peut resserrer l''espace : le dépôt suivant est refusé', $$select public.ajouter_document(t.id('org_alice'), 'z.pdf', 'autre', null, null, encode('%PDF-'::bytea || decode(repeat('46', 1000000), 'hex'), 'base64'), repeat('4', 64))$$, 'GF130');
select public.supprimer_document((select id from public.documents where nom = 'limite.pdf'));
select t.vaut('supprimer libère l''espace', $$select utilise_octets from public.stockage_documents where organisation_id = t.id('org_alice')$$, '15');
select t.vaut('le dépôt passe de nouveau', $$select (public.ajouter_document(t.id('org_alice'), 'z.pdf', 'autre', null, null, encode('%PDF-'::bytea || decode(repeat('46', 1000000), 'hex'), 'base64'), repeat('4', 64))) is not null$$, 'true');

-- Rattachement : jamais à la location ou au logement d'un autre compte.
select t.connecter(t.id('bruno'));
select t.refuse('une location d''un autre compte', $$select public.ajouter_document(t.id('org_bruno'), 'x.pdf', 'autre', t.id('bail_a'), null, 'JVBERi0xLjQK', repeat('7', 64))$$, 'GF130');
select t.refuse('un logement d''un autre compte', $$select public.ajouter_document(t.id('org_bruno'), 'x.pdf', 'autre', null, t.id('lot_a'), 'JVBERi0xLjQK', repeat('7', 64))$$, 'GF130');

-- Cloisonnement et rôles.
select t.vaut('un autre compte ne voit aucun document', $$select count(*) from public.documents$$, '0');
select t.vaut('ni ne lit leur contenu', $$select public.lire_document(t.id('doc')) is null$$, 'true');
select t.refuse('ni n''en supprime', $$select public.supprimer_document(t.id('doc'))$$, '42501');
select t.refuse('ni ne dépose chez Alice', $$select public.ajouter_document(t.id('org_alice'), 'x.pdf', 'autre', null, null, 'JVBERi0xLjQK', repeat('7', 64))$$, '42501');
select t.connecter(t.id('denis'));
select t.vaut('le lecteur voit et lit', $$select count(*) || '/' || (public.lire_document(t.id('doc')) is not null) from public.documents$$, '2/true');
select t.refuse('mais ne supprime pas', $$select public.supprimer_document(t.id('doc'))$$, '42501');
select t.refuse('ni ne dépose', $$select public.ajouter_document(t.id('org_alice'), 'x.pdf', 'autre', null, null, 'JVBERi0xLjQK', repeat('7', 64))$$, '42501');

-- Administration : espace de chaque offre.
select t.connecter(t.id('bruno'));
select t.refuse('un compte ordinaire ne règle pas l''espace', $$select public.admin_changer_stockage('gratuit', 1)$$, '42501');
