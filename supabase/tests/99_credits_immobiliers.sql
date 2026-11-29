-- Crédit immobilier d'un logement : cloisonnement, droits d'écriture, contrôles.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
select t.connecter(t.id('alice'));
insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'Lilas');
insert into public.credits_immobiliers (organisation_id, lot_id, capital_cents, taux_bp, duree_mois, date_debut, assurance_mensuelle_cents)
  values (t.id('org_alice'), (select id from public.lots where designation = 'Lilas'), 10000000, 350, 240, '2026-07-01', 2500);
select t.vaut('le crédit s''enregistre', $$select count(*) from public.credits_immobiliers$$, '1');
select t.refuse('un seul crédit par logement', $$insert into public.credits_immobiliers (organisation_id, lot_id, capital_cents, taux_bp, duree_mois, date_debut)
  values (t.id('org_alice'), (select id from public.lots where designation = 'Lilas'), 5000000, 300, 120, '2026-07-01')$$, '23505');
select t.refuse('un capital nul est refusé', $$update public.credits_immobiliers set capital_cents = 0$$, '23514');
select t.refuse('une durée de 0 mois aussi', $$update public.credits_immobiliers set duree_mois = 0$$, '23514');
select t.connecter(t.id('bruno'));
select t.vaut('un autre compte ne voit pas le crédit', $$select count(*) from public.credits_immobiliers$$, '0');
select t.refuse('ni ne l''ajoute sur le logement d''Alice', $$insert into public.credits_immobiliers (organisation_id, lot_id, capital_cents, taux_bp, duree_mois, date_debut)
  values (t.id('org_bruno'), (select id from public.lots where designation = 'Lilas'), 5000000, 300, 120, '2026-07-01')$$, 'GF220');
select t.connecter(t.id('denis'));
select t.vaut('le lecteur voit le crédit', $$select count(*) from public.credits_immobiliers$$, '1');
select t.vaut('mais ne le modifie pas', $$with m as (update public.credits_immobiliers set taux_bp = 100 returning 1) select count(*) from m$$, '0');
select t.vaut('ni ne le supprime', $$with m as (delete from public.credits_immobiliers returning 1) select count(*) from m$$, '0');
