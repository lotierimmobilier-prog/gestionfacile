-- Signature et tampon : offres Plus et Pro Agence, formes contrôlées.
select t.connecter(t.id('chloe'));
insert into t.ids select 'org_chloe', public.creer_organisation('Agence Chloé', 'agence');
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('chloe'));
insert into public.organisation_marque (organisation_id, couleur, raison_sociale) values (t.id('org_chloe'), '#0f5c4a', 'Agence Chloé SAS');
select t.lignes('l''agence Pro dépose sa signature', $$update public.organisation_marque set signature_type = 'image/png', signature_base64 = 'iVBORw0KGgo=' where organisation_id = t.id('org_chloe')$$, 1);
select t.lignes('et son tampon', $$update public.organisation_marque set tampon_type = 'image/png', tampon_base64 = 'iVBORw0KGgo=' where organisation_id = t.id('org_chloe')$$, 1);
select t.vaut('le journal ne garde pas le contenu des images', $$select (details ? 'signature_base64' or details ? 'tampon_base64')::text from public.journal_audit where entite = 'organisation_marque' order by id desc limit 1$$, 'false');
select t.refuse('une signature sans son type', $$update public.organisation_marque set signature_type = null where organisation_id = t.id('org_chloe')$$);
select t.refuse('un tampon en SVG', $$update public.organisation_marque set tampon_type = 'image/svg+xml', tampon_base64 = 'PHN2Zz4=' where organisation_id = t.id('org_chloe')$$);
select t.refuse('une signature de plus de 200 Ko', $$update public.organisation_marque set signature_base64 = repeat('A', 280000) where organisation_id = t.id('org_chloe')$$);
select t.lignes('elle les retire', $$update public.organisation_marque set signature_type = null, signature_base64 = null, tampon_type = null, tampon_base64 = null where organisation_id = t.id('org_chloe')$$, 1);
-- Offre Plus : la signature et le tampon se posent, comme le logo ; les informations légales restent réservées à la Pro Agence.
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_chloe');
select t.connecter(t.id('chloe'));
select t.lignes('l''offre Plus pose sa signature', $$update public.organisation_marque set signature_type = 'image/png', signature_base64 = 'iVBORw0KGgo=' where organisation_id = t.id('org_chloe')$$, 1);
select t.lignes('et son tampon', $$update public.organisation_marque set tampon_type = 'image/png', tampon_base64 = 'iVBORw0KGgo=' where organisation_id = t.id('org_chloe')$$, 1);
select t.refuse('mais pas les informations légales', $$update public.organisation_marque set raison_sociale = 'Autre SAS' where organisation_id = t.id('org_chloe')$$, 'GF004');
-- Offre gratuite : ni signature ni tampon.
select t.role('service_role');
update public.abonnements set plan_code = 'gratuit' where organisation_id = t.id('org_chloe');
select t.connecter(t.id('chloe'));
select t.refuse('offre gratuite : pas de signature', $$update public.organisation_marque set signature_type = 'image/png', signature_base64 = 'iVBORw0KGgo=' where organisation_id = t.id('org_chloe')$$, 'GF004');
