-- Lot 6 — relances d'impayés : niveaux selon l'ancienneté du retard.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'A'), (t.id('org_alice'), 'B'), (t.id('org_alice'), 'C'), (t.id('org_alice'), 'D') returning id, designation)
insert into t.ids select 'lot_' || lower(designation), id from l;
-- Retards de 3, 7, 20 et 45 jours : le loyer est dû à la date d'entrée.
insert into t.ids select 'bail_' || x.nom, public.creer_location(t.id('org_alice'), t.id('lot_' || x.nom), jsonb_build_object('nom', 'Loc ' || x.nom),
  jsonb_build_object('type', 'vide', 'date_debut', current_date - x.jours, 'loyer_cents', 60000))
  from (values ('a', 3), ('b', 7), ('c', 20), ('d', 45)) x(nom, jours);

select t.vaut('3 jours de retard : pas encore de relance', $$select public.relance_a_faire(t.id('bail_a')) is null$$, 'true');
select t.vaut('7 jours : relance simple', $$select (r ->> 'niveau') || '/' || (r ->> 'jours_retard') from public.relance_a_faire(t.id('bail_b')) r$$, '1/7');
select t.vaut('20 jours : seconde relance', $$select public.relance_a_faire(t.id('bail_c')) ->> 'niveau'$$, '2');
select t.vaut('45 jours : mise en demeure', $$select public.relance_a_faire(t.id('bail_d')) ->> 'niveau'$$, '3');
select t.vaut('la relance porte sur tout ce qui est en retard', $$select (public.relance_a_faire(t.id('bail_d')) ->> 'reste_cents')::int >= 60000$$, 'true');
select t.vaut('trois locations sont à relancer', $$select count(*) from public.relances_a_faire$$, '3');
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
select t.refuse('une relance ne se modifie pas', $$update public.relances set niveau = 3 where id = t.id('r1')$$);
select t.refuse('ni ne se supprime', $$delete from public.relances where id = t.id('r1')$$);

select t.connecter(t.id('bruno'));
select t.vaut('un autre compte ne voit ni relances ni retards', $$select (select count(*) from public.relances) + (select count(*) from public.relances_a_faire)$$, '0');
select t.refuse('ni ne relance un locataire d''Alice', $$select public.enregistrer_relance(t.id('bail_c'))$$, '42501');
select t.connecter(t.id('denis'));
select t.vaut('le lecteur voit ce qui est à relancer', $$select count(*) from public.relances_a_faire$$, '1');
select t.refuse('mais ne relance pas', $$select public.enregistrer_relance(t.id('bail_c'))$$, '42501');
