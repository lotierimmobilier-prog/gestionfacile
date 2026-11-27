-- Personnalisation réservée aux agences : couleur, logo, informations légales.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('chloe'));
insert into t.ids select 'org_chloe', public.creer_organisation('Agence Chloé', 'agence');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values
  (t.id('org_chloe'), t.id('denis'), 'gestionnaire'), (t.id('org_chloe'), t.id('emma'), 'locataire');

-- L'agence personnalise ---------------------------------------------------------
select t.connecter(t.id('chloe'));
select t.vaut('l''offre Pro ouvre la personnalisation',
  $$select public.a_fonctionnalite(t.id('org_chloe'), 'marque_personnalisee')$$, 'true');
select t.lignes('la propriétaire de l''agence enregistre sa marque',
  $$insert into public.organisation_marque (organisation_id, couleur, raison_sociale, siret, carte_pro_numero, carte_pro_delivree_par, garant_nom)
    values (t.id('org_chloe'), '#7a1f3d', 'Agence Chloé SAS', '12345678900011', 'CPI 6901 2026 000 000 001', 'CCI Lyon Métropole', 'Garant de recette')$$, 1);
select t.lignes('puis la modifie', $$update public.organisation_marque set couleur = '#0f5c4a' where organisation_id = t.id('org_chloe')$$, 1);
select t.lignes('elle dépose un logo',
  $$update public.organisation_marque set logo_type = 'image/png', logo_base64 = 'iVBORw0KGgo=' where organisation_id = t.id('org_chloe')$$, 1);
select t.lignes('puis le retire',
  $$update public.organisation_marque set logo_type = null, logo_base64 = null where organisation_id = t.id('org_chloe')$$, 1);

-- Refus de forme ------------------------------------------------------------------
select t.refuse('couleur qui n''est pas un code hexadécimal',
  $$update public.organisation_marque set couleur = 'rouge' where organisation_id = t.id('org_chloe')$$);
select t.refuse('couleur porteuse de code',
  $$update public.organisation_marque set couleur = '#fff;}body{display:none' where organisation_id = t.id('org_chloe')$$);
select t.refuse('logo en SVG (peut contenir du script)',
  $$update public.organisation_marque set logo_type = 'image/svg+xml', logo_base64 = 'PHN2Zz4=' where organisation_id = t.id('org_chloe')$$);
select t.refuse('logo sans son type',
  $$update public.organisation_marque set logo_base64 = 'iVBORw0KGgo=' where organisation_id = t.id('org_chloe')$$);
select t.refuse('logo qui n''est pas du base64',
  $$update public.organisation_marque set logo_type = 'image/png', logo_base64 = '"><script>' where organisation_id = t.id('org_chloe')$$);
select t.refuse('logo de plus de 200 Ko',
  $$update public.organisation_marque set logo_type = 'image/png', logo_base64 = repeat('A', 280000) where organisation_id = t.id('org_chloe')$$);
select t.refuse('SIRET mal formé',
  $$update public.organisation_marque set siret = '123' where organisation_id = t.id('org_chloe')$$);

-- Qui peut quoi --------------------------------------------------------------------
select t.connecter(t.id('denis'));
select t.vaut('le gestionnaire voit la marque de son agence', $$select couleur from public.organisation_marque$$, '#0f5c4a');
select t.lignes('mais ne la modifie pas', $$update public.organisation_marque set couleur = '#000000'$$, 0);
select t.connecter(t.id('emma'));
select t.vaut('un locataire ne lit pas la table (son espace recevra la marque par une fonction dédiée)',
  $$select count(*) from public.organisation_marque$$, '0');
select t.connecter(t.id('alice'));
select t.vaut('un autre compte ne voit pas la marque de l''agence', $$select count(*) from public.organisation_marque$$, '0');
select t.vaut('l''offre gratuite n''ouvre pas la personnalisation',
  $$select public.a_fonctionnalite(t.id('org_alice'), 'marque_personnalisee')$$, 'false');
select t.refuse('un particulier ne personnalise pas',
  $$insert into public.organisation_marque (organisation_id, couleur) values (t.id('org_alice'), '#7a1f3d')$$, 'GF004');
select t.refuse('ni ne pose une marque sur l''agence d''un autre',
  $$insert into public.organisation_marque (organisation_id, couleur) values (t.id('org_chloe'), '#7a1f3d')$$);

-- Fin d'essai : la marque reste lisible, plus modifiable ------------------------------
select t.role('service_role');
update public.abonnements set essai_fin = current_date - 1 where organisation_id = t.id('org_chloe');
select t.connecter(t.id('chloe'));
select t.vaut('essai terminé : la marque enregistrée reste lisible', $$select count(*) from public.organisation_marque$$, '1');
select t.refuse('mais ne se modifie plus',
  $$update public.organisation_marque set couleur = '#123456' where organisation_id = t.id('org_chloe')$$, 'GF004');
select t.vaut('une modification de la marque est journalisée, sans le contenu du logo',
  $$select count(*) || '/' || bool_or(details::text like '%iVBOR%') from public.journal_audit where entite = 'organisation_marque'$$, '4/false');
