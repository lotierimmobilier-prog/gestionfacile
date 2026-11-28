-- Lot 6 — modèles de courriers personnalisés.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
select t.connecter(t.id('alice'));

select t.refuse('offre gratuite : pas de modèle personnalisé', $$select public.enregistrer_modele(t.id('org_alice'), 'relance_1', 'Rappel', 'Vous devez {{montant}}.')$$, 'GF004');
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
select t.connecter(t.id('alice'));

select t.refuse('un modèle sans le montant', $$select public.enregistrer_modele(t.id('org_alice'), 'relance_1', 'Rappel', 'Pensez à votre loyer.')$$, 'GF071');
select t.refuse('une variable inconnue', $$select public.enregistrer_modele(t.id('org_alice'), 'relance_1', 'Rappel', 'Vous devez {{montant}} à {{banque}}.')$$, 'GF071');
select t.refuse('un titre vide', $$select public.enregistrer_modele(t.id('org_alice'), 'relance_1', '  ', 'Vous devez {{montant}}.')$$, 'GF071');
select t.refuse('un modèle qui n''existe pas', $$select public.enregistrer_modele(t.id('org_alice'), 'quittance', 'Titre', 'Vous devez {{montant}}.')$$, 'GF071');
select t.refuse('une écriture directe dans la table', $$insert into public.modeles_documents values (t.id('org_alice'), 'relance_1', 'T', '{{montant}}')$$);

select public.enregistrer_modele(t.id('org_alice'), 'relance_1', ' Petit rappel ', 'Bonjour, il reste {{montant}} depuis le {{depuis}}.');
select t.vaut('le modèle est enregistré, sans espaces autour', $$select titre from public.modeles_documents where code = 'relance_1'$$, 'Petit rappel');
select public.enregistrer_modele(t.id('org_alice'), 'relance_1', 'Rappel amical', 'Il reste {{montant}}.');
select t.vaut('un second enregistrement le remplace', $$select count(*) || '/' || max(titre) from public.modeles_documents$$, '1/Rappel amical');
select t.vaut('la modification est tracée', $$select count(*) from public.journal_audit where entite = 'modeles_documents'$$, '2');

-- Une relance garde le texte en vigueur le jour où elle est faite.
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'A'), (t.id('org_alice'), 'B') returning id, designation)
insert into t.ids select 'lot_' || lower(designation), id from l;
insert into t.ids select 'bail_' || x.nom, public.creer_location(t.id('org_alice'), t.id('lot_' || x.nom), jsonb_build_object('nom', 'Loc ' || x.nom),
  jsonb_build_object('type', 'vide', 'date_debut', current_date - x.jours, 'loyer_cents', 60000))
  from (values ('a', 7), ('b', 20)) x(nom, jours);
insert into t.ids select 'r1', public.enregistrer_relance(t.id('bail_a'));
select t.vaut('la relance reprend le modèle du compte', $$select modele_titre || ' : ' || modele_corps from public.relances where id = t.id('r1')$$, 'Rappel amical : Il reste {{montant}}.');
insert into t.ids select 'r2', public.enregistrer_relance(t.id('bail_b'));
select t.vaut('un niveau sans modèle garde le texte d''origine', $$select modele_corps is null from public.relances where id = t.id('r2')$$, 'true');
select public.enregistrer_modele(t.id('org_alice'), 'relance_1', 'Autre titre', 'Autre texte, {{montant}}.');
select t.vaut('changer le modèle ne réécrit pas la lettre déjà faite', $$select modele_titre from public.relances where id = t.id('r1')$$, 'Rappel amical');

select public.retablir_modele(t.id('org_alice'), 'relance_1');
select t.vaut('rétablir supprime le modèle du compte', $$select count(*) from public.modeles_documents$$, '0');

-- Cloisonnement et rôles.
select public.enregistrer_modele(t.id('org_alice'), 'relance_3', 'Mise en demeure', 'Réglez {{montant}} sous huit jours.');
select t.connecter(t.id('bruno'));
select t.vaut('un autre compte ne voit pas les modèles d''Alice', $$select count(*) from public.modeles_documents$$, '0');
select t.refuse('ni ne les modifie', $$select public.enregistrer_modele(t.id('org_alice'), 'relance_3', 'X', '{{montant}}')$$, '42501');
select t.refuse('ni ne les rétablit', $$select public.retablir_modele(t.id('org_alice'), 'relance_3')$$, '42501');
select t.connecter(t.id('denis'));
select t.vaut('le lecteur voit le modèle', $$select count(*) from public.modeles_documents$$, '1');
select t.refuse('mais ne le modifie pas', $$select public.enregistrer_modele(t.id('org_alice'), 'relance_3', 'X', '{{montant}}')$$, '42501');

