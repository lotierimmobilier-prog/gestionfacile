-- Logo et couleur : offres payantes ; informations légales d'agence : Pro seulement.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'agence');
select t.role('service_role');
update public.abonnements set plan_code = 'plus', statut = 'actif' where organisation_id = t.id('org_alice');
update public.abonnements set plan_code = 'pro', statut = 'actif' where organisation_id = t.id('org_bruno');

select t.connecter(t.id('chloe'));
insert into t.ids select 'org_chloe', public.creer_organisation('Chloé Test', 'particulier');
select t.refuse('l''offre gratuite n''a ni couleur ni logo', $$insert into public.organisation_marque (organisation_id, couleur) values (t.id('org_chloe'), '#0f5c4a')$$, 'GF004');

select t.connecter(t.id('alice'));
select t.lignes('Plus : choisit sa couleur', $$insert into public.organisation_marque (organisation_id, couleur) values (t.id('org_alice'), '#0f5c4a')$$, 1);
select t.lignes('Plus : ajoute son logo', $$update public.organisation_marque set logo_type = 'image/png', logo_base64 = 'iVBORw0KGgo=' where organisation_id = t.id('org_alice')$$, 1);
select t.lignes('Plus : change de couleur', $$update public.organisation_marque set couleur = '#7a3b8f' where organisation_id = t.id('org_alice')$$, 1);
select t.lignes('Plus : retire son logo', $$update public.organisation_marque set logo_type = null, logo_base64 = null where organisation_id = t.id('org_alice')$$, 1);
select t.refuse('Plus : pas d''informations légales d''agence', $$update public.organisation_marque set raison_sociale = 'Alice SAS' where organisation_id = t.id('org_alice')$$, 'GF004');
select t.refuse('Plus : ni de carte professionnelle', $$update public.organisation_marque set carte_pro_numero = 'CPI 1234' where organisation_id = t.id('org_alice')$$, 'GF004');

select t.connecter(t.id('bruno'));
select t.lignes('Pro : tout, dès l''insertion', $$insert into public.organisation_marque (organisation_id, couleur, raison_sociale, carte_pro_numero) values (t.id('org_bruno'), '#0f5c4a', 'Bruno SAS', 'CPI 1234')$$, 1);
select t.lignes('Pro : modifie les informations légales', $$update public.organisation_marque set raison_sociale = 'Bruno Immobilier' where organisation_id = t.id('org_bruno')$$, 1);

-- Une offre qui retombe au gratuit ne modifie plus rien.
select t.role('service_role');
update public.abonnements set plan_code = 'gratuit' where organisation_id = t.id('org_alice');
select t.connecter(t.id('alice'));
select t.refuse('retour au gratuit : plus de changement de couleur', $$update public.organisation_marque set couleur = '#000080' where organisation_id = t.id('org_alice')$$, 'GF004');
select t.vaut('mais la couleur déjà choisie reste lisible', $$select couleur from public.organisation_marque where organisation_id = t.id('org_alice')$$, '#7a3b8f');
