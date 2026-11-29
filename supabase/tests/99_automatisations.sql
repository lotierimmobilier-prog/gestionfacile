-- Automatisations de nuit : retard, rapprochement automatique, révision automatique, droits.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'Studio auto') returning id)
insert into t.ids select 'lot', id from l;
insert into t.ids select 'bail', public.creer_location(t.id('org_alice'), t.id('lot'), '{"prenom":"Camille","nom":"Durand"}', jsonb_build_object('type', 'vide', 'date_debut', current_date - 400, 'loyer_cents', 65000, 'charges_cents', 0, 'revision_clause', true));

-- Retard : une échéance en retard est annoncée une fois
select t.role('service_role');
select t.vaut('des loyers en retard sont à annoncer', $$select count(*) > 0 from public.retards_a_annoncer() where bail_id = t.id('bail')$$, 'true');
select public.marquer_retards_annonces(array(select echeance_id from public.retards_a_annoncer() where bail_id = t.id('bail')));
select t.vaut('annoncés, ils ne reviennent pas', $$select count(*) from public.retards_a_annoncer() where bail_id = t.id('bail')$$, '0');

-- Rapprochement automatique : désactivé par défaut
select t.connecter(t.id('alice'));
select public.importer_releve(t.id('org_alice'), 'n.csv', 'csv', jsonb_build_array(jsonb_build_object('date', current_date - 2, 'libelle', 'VIR DURAND CAMILLE', 'montant_cents', 65000)));
insert into t.ids select 'ligne', id from public.releves_lignes where organisation_id = t.id('org_alice') limit 1;
select t.role('service_role');
select t.vaut('par défaut, rien à rapprocher automatiquement', $$select count(*) from public.rapprochements_auto_a_faire()$$, '0');
select t.vaut('et la fonction ne fait rien', $$select public.rapprocher_ligne_auto(t.id('ligne'), t.id('bail')) is null$$, 'true');
select t.connecter(t.id('alice'));
select public.regler_automatisations(t.id('org_alice'), true, true, false);
select t.role('service_role');
select t.vaut('activé, la ligne est proposée', $$select count(*) from public.rapprochements_auto_a_faire()$$, '1');
select t.vaut('le rapprochement crée le paiement', $$select public.rapprocher_ligne_auto(t.id('ligne'), t.id('bail')) is not null$$, 'true');
select t.vaut('la ligne est rapprochée et marquée automatique', $$select statut || '/' || automatique from public.releves_lignes where id = t.id('ligne')$$, 'rapproche/true');
select t.vaut('un paiement existe, avec écriture comptable', $$select count(*) from public.paiements where bail_id = t.id('bail') and ecriture_id is not null and montant_cents = 65000$$, '1');
select t.vaut('un second passage ne double rien', $$select public.rapprocher_ligne_auto(t.id('ligne'), t.id('bail')) is null$$, 'true');
-- annulation par le bailleur : la ligne revient mais n'est jamais reprise
select t.connecter(t.id('alice'));
select public.annuler_paiement((select id from public.paiements where bail_id = t.id('bail')), 'erreur');
select t.role('service_role');
select t.vaut('la ligne libérée revient à traiter', $$select statut from public.releves_lignes where id = t.id('ligne')$$, 'a_traiter');
select t.vaut('mais l''automatique ne la reprend pas', $$select count(*) from public.rapprochements_auto_a_faire()$$, '0');

-- Révision automatique : offre payante requise, et seulement si possible
select t.connecter(t.id('alice'));
select t.refuse('offre gratuite : pas de révision automatique', $$select public.regler_automatisations(t.id('org_alice'), true, false, true)$$, 'GF004');
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
update public.baux set irl_trimestre = 2 where id = t.id('bail');
update public.locataires set email = 'camille@exemple.test' where id in (select locataire_id from public.bail_parties where bail_id = t.id('bail'));
select t.vaut('révision désactivée : rien à faire', $$select count(*) from public.revisions_auto_a_faire()$$, '0');
select t.connecter(t.id('alice'));
select public.regler_automatisations(t.id('org_alice'), true, false, true);
select t.role('service_role');
select t.vaut('activée : le bail est proposé', $$select count(*) from public.revisions_auto_a_faire() where bail_id = t.id('bail')$$, '1');
select t.vaut('la révision s''applique', $$select public.appliquer_revision_auto(t.id('bail')) is not null$$, 'true');
select t.vaut('elle est marquée automatique', $$select count(*) from public.revisions where bail_id = t.id('bail') and automatique$$, '1');
select t.vaut('le loyer a bougé', $$select loyer_cents <> 65000 from public.baux where id = t.id('bail')$$, 'true');
select t.vaut('la lettre est à envoyer', $$select count(*) from public.revisions_a_envoyer() where bail_id = t.id('bail')$$, '1');
select t.vaut('un second passage ne refait rien', $$select public.appliquer_revision_auto(t.id('bail')) is null$$, 'true');

-- Droits
select t.connecter(t.id('bruno'));
select t.refuse('un autre compte ne règle pas', $$select public.regler_automatisations(t.id('org_alice'), false, true, false)$$, '42501');
select t.refuse('un utilisateur n''appelle pas le rapprochement automatique', $$select public.rapprocher_ligne_auto(t.id('ligne'), t.id('bail'))$$, '42501');
select t.refuse('ni la révision automatique', $$select public.appliquer_revision_auto(t.id('bail'))$$, '42501');
select t.refuse('ni la liste des retards', $$select * from public.retards_a_annoncer()$$, '42501');
