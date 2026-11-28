-- Lot 6 — relances d'impayés : niveaux selon l'ancienneté du retard.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'A'), (t.id('org_alice'), 'B'), (t.id('org_alice'), 'C'), (t.id('org_alice'), 'D'), (t.id('org_alice'), 'E') returning id, designation)
insert into t.ids select 'lot_' || lower(designation), id from l;
-- Retards de 3, 7, 13, 45 et 20 jours : le loyer est dû à la date d'entrée.
insert into t.ids select 'bail_' || x.nom, public.creer_location(t.id('org_alice'), t.id('lot_' || x.nom), jsonb_build_object('nom', 'Loc ' || x.nom),
  jsonb_build_object('type', 'vide', 'date_debut', current_date - x.jours, 'loyer_cents', 60000))
  from (values ('a', 3), ('b', 7), ('c', 13), ('d', 45), ('e', 20)) x(nom, jours);

select t.vaut('3 jours de retard : pas encore de relance', $$select public.relance_a_faire(t.id('bail_a')) is null$$, 'true');
select t.vaut('7 jours : relance simple', $$select (r ->> 'niveau') || '/' || (r ->> 'jours_retard') from public.relance_a_faire(t.id('bail_b')) r$$, '1/7');
select t.vaut('13 jours : seconde relance', $$select public.relance_a_faire(t.id('bail_c')) ->> 'niveau'$$, '2');
select t.vaut('20 jours : dernier rappel', $$select public.relance_a_faire(t.id('bail_e')) ->> 'niveau'$$, '3');
select t.vaut('45 jours : mise en demeure, en recommandé', $$select (r ->> 'niveau') || '/' || (r ->> 'recommande') from public.relance_a_faire(t.id('bail_d')) r$$, '4/true');
select t.vaut('la relance porte sur tout ce qui est en retard', $$select (public.relance_a_faire(t.id('bail_d')) ->> 'reste_cents')::int >= 60000$$, 'true');
select t.vaut('quatre locations sont à relancer', $$select count(*) from public.relances_a_faire$$, '4');
select t.refuse('relancer un locataire à jour ou trop peu en retard', $$select public.enregistrer_relance(t.id('bail_a'))$$, 'GF070');

insert into t.ids select 'r1', public.enregistrer_relance(t.id('bail_b'));
select t.vaut('la relance garde son niveau et le montant réclamé', $$select niveau || '/' || (reste_cents > 0) from public.relances where id = t.id('r1')$$, '1/true');
select t.vaut('le même niveau ne se relance pas deux fois', $$select public.relance_a_faire(t.id('bail_b')) is null$$, 'true');
select t.refuse('ni par un second clic', $$select public.enregistrer_relance(t.id('bail_b'))$$, 'GF070');
insert into t.ids select 'r3', public.enregistrer_relance(t.id('bail_d'));
select t.vaut('après une mise en demeure, plus de relance automatique', $$select public.relance_a_faire(t.id('bail_d')) is null$$, 'true');

-- Le locataire paie : la série repart de zéro au prochain impayé.
select public.enregistrer_paiement(t.id('bail_b'), (select reste_cents from public.relances where id = t.id('r1')), current_date, 'virement', 'locataire', null);
select t.vaut('une fois payé, plus rien à relancer', $$select count(*) from public.relances_a_faire where bail_id = t.id('bail_b')$$, '0');
select t.refuse('une relance ne se modifie pas', $$update public.relances set niveau = 4 where id = t.id('r1')$$);
select t.refuse('ni ne se supprime', $$delete from public.relances where id = t.id('r1')$$);

select t.connecter(t.id('bruno'));
select t.vaut('un autre compte ne voit ni relances ni retards', $$select (select count(*) from public.relances) + (select count(*) from public.relances_a_faire)$$, '0');
select t.refuse('ni ne relance un locataire d''Alice', $$select public.enregistrer_relance(t.id('bail_c'))$$, '42501');
select t.connecter(t.id('denis'));
select t.vaut('le lecteur voit ce qui est à relancer', $$select count(*) from public.relances_a_faire$$, '2');
select t.refuse('mais ne relance pas', $$select public.enregistrer_relance(t.id('bail_c'))$$, '42501');

-- Recommandé de la mise en demeure ---------------------------------------------------------------
select t.connecter(t.id('alice'));
select t.refuse('une relance simple ne se note pas en recommandé', $$select public.noter_recommande(t.id('r1'), current_date, null)$$, 'GF070');
select t.refuse('une date de dépôt à venir', $$select public.noter_recommande(t.id('r3'), current_date + 1, null)$$, 'GF070');
select public.noter_recommande(t.id('r3'), current_date, ' 1A 123 456 7890 1 ');
select t.vaut('le recommandé est noté avec son numéro', $$select numero from public.relances_recommandes where relance_id = t.id('r3')$$, '1A 123 456 7890 1');
select t.refuse('il ne se note pas deux fois', $$select public.noter_recommande(t.id('r3'), current_date, null)$$, 'GF070');
select t.connecter(t.id('bruno'));
select t.vaut('un autre compte ne voit pas les recommandés', $$select count(*) from public.relances_recommandes$$, '0');
select t.connecter(t.id('denis'));
select t.refuse('le lecteur ne note pas de recommandé', $$select public.noter_recommande(t.id('r3'), current_date, null)$$, '42501');

-- Relances automatiques ----------------------------------------------------------------------------
select t.connecter(t.id('bruno'));
select t.refuse('offre gratuite : pas de relance automatique', $$select public.regler_relances_auto(t.id('org_bruno'), true)$$, 'GF004');
select t.refuse('le passage quotidien n''est pas ouvert aux utilisateurs', $$select * from public.relances_auto_a_faire()$$, '42501');
select t.refuse('ni l''enregistrement automatique', $$select public.enregistrer_relance_auto(t.id('bail_c'))$$, '42501');
select t.role('service_role');
select t.vaut('option désactivée par défaut : rien à faire', $$select count(*) from public.relances_auto_a_faire()$$, '0');
select t.refuse('et rien ne s''enregistre', $$select public.enregistrer_relance_auto(t.id('bail_c'))$$, 'GF070');
select t.connecter(t.id('alice'));
select public.regler_relances_auto(t.id('org_alice'), true);
select t.role('service_role');
select t.vaut('option active : les locations en retard non relancées', $$select count(*) from public.relances_auto_a_faire()$$, '2');
insert into t.ids select 'ra', public.enregistrer_relance_auto(t.id('bail_c'));
select t.vaut('la relance est marquée automatique', $$select niveau || '/' || automatique from public.relances where id = t.id('ra')$$, '2/true');
select t.vaut('elle ne revient pas au passage suivant', $$select count(*) from public.relances_auto_a_faire()$$, '1');
update public.abonnements set plan_code = 'gratuit' where organisation_id = t.id('org_alice');
select t.vaut('offre redevenue gratuite : plus de passage', $$select count(*) from public.relances_auto_a_faire()$$, '0');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
select t.connecter(t.id('alice'));
select public.regler_relances_auto(t.id('org_alice'), false);
select t.role('service_role');
select t.vaut('option coupée : plus de passage', $$select count(*) from public.relances_auto_a_faire()$$, '0');
