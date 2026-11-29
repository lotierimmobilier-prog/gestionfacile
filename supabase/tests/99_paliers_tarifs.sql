-- Paliers de tarif : lecture publique, écriture interdite, un seul palier illimité.
select t.role('anon');
select t.vaut('le tarif est public', $$select count(*) > 5 from public.paliers_tarifs where plan_code = 'plus'$$, 'true');
select t.vaut('le dernier palier est l''illimité à 87 €', $$select prix_mensuel_cents from public.paliers_tarifs where plan_code = 'plus' and lots_max is null$$, '8700');
select t.vaut('les paliers croissent avec les logements', $$select bool_and(prix >= precedent) from (select prix_mensuel_cents as prix, coalesce(lag(prix_mensuel_cents) over (order by ordre), 0) as precedent from public.paliers_tarifs where plan_code = 'plus') x$$, 'true');
select t.refuse('un visiteur ne modifie pas les prix', $$update public.paliers_tarifs set prix_mensuel_cents = 0$$, '42501');
select t.connecter(t.id('alice'));
select t.refuse('ni un utilisateur', $$insert into public.paliers_tarifs (plan_code, ordre, lots_max, prix_mensuel_cents) values ('plus', 99, 999, 1)$$, '42501');
select t.role('service_role');
select t.refuse('un seul palier illimité', $$insert into public.paliers_tarifs (plan_code, ordre, lots_max, prix_mensuel_cents) values ('plus', 98, null, 1)$$, '23505');
