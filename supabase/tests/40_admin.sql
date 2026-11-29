-- Administration de la plateforme : désignation par adresse e-mail, liste des comptes, changement d'offre.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('chloe'));
insert into t.ids select 'org_chloe', public.creer_organisation('Agence Chloé', 'agence');

-- Désignation ---------------------------------------------------------------------
select t.connecter(t.id('alice'));
select t.refuse('un utilisateur ne se désigne pas administrateur', $$select public.admin_designer('alice@exemple.test')$$);
select t.refuse('ni n''écrit dans la table', $$insert into public.administrateurs (user_id) values (t.id('alice'))$$);
select t.vaut('personne n''est administrateur au départ', $$select public.est_admin_plateforme()$$, 'false');
select t.role('anon');
select t.refuse('un visiteur non plus', $$select public.admin_designer('alice@exemple.test')$$);

-- Le serveur (ici le rôle d'administration de la base) désigne.
select t.role('postgres');
select t.vaut('désignation d''un compte existant et confirmé', $$select public.admin_designer('  Bruno@Exemple.test ')$$, 'actif');
select t.vaut('désignation d''une adresse pas encore inscrite', $$select public.admin_designer('futur@exemple.test')$$, 'en attente');
select t.vaut('désignation d''un compte dont l''adresse n''est pas confirmée', $$
  with u as (insert into auth.users (email, email_confirmed_at) values ('nonconfirme@exemple.test', null) returning id)
  select public.admin_designer('nonconfirme@exemple.test') from u$$, 'en attente');
select t.vaut('une adresse non confirmée ne donne aucun droit', $$select count(*) from public.administrateurs$$, '1');
with u as (insert into auth.users (email) values ('futur@exemple.test') returning id) insert into t.ids select 'futur', id from u;
select t.vaut('l''adresse attendue devient administratrice à son inscription', $$select count(*) from public.administrateurs where user_id = t.id('futur')$$, '1');
update auth.users set email_confirmed_at = now() where email = 'nonconfirme@exemple.test';
select t.vaut('et celle qui confirme son adresse aussi', $$select count(*) from public.administrateurs$$, '3');
select t.vaut('une inscription ordinaire ne donne rien', $$
  with u as (insert into auth.users (email) values ('quidam@exemple.test') returning id)
  select count(*) from public.administrateurs a join u on u.id = a.user_id$$, '0');

-- Ce que voit et fait l'administrateur ---------------------------------------------
select t.connecter(t.id('bruno'));
select t.vaut('Bruno est administrateur', $$select public.est_admin_plateforme()$$, 'true');
select t.vaut('il liste tous les comptes', $$select count(*) from public.admin_organisations()$$, '2');
select t.vaut('avec leur offre et leur nombre de lots',
  $$select plan_code || '/' || statut || '/' || lots from public.admin_organisations() where id = t.id('org_chloe')$$, 'pro/essai/0');
select t.vaut('mais ne lit toujours pas les données des comptes', $$select count(*) from public.organisations$$, '0');
select t.vaut('ni leurs lots', $$select count(*) from public.lots$$, '0');
select t.lignes('il passe le compte d''Alice sur l''offre Plus',
  $$select public.admin_changer_offre(t.id('org_alice'), 'plus', 'actif', null)$$, 1);
select t.lignes('et prolonge l''essai de l''agence',
  $$select public.admin_changer_offre(t.id('org_chloe'), 'pro', 'essai', current_date + 90)$$, 1);
select t.refuse('une offre inconnue', $$select public.admin_changer_offre(t.id('org_alice'), 'platine', 'actif', null)$$);
select t.refuse('un essai sans date de fin', $$select public.admin_changer_offre(t.id('org_alice'), 'plus', 'essai', null)$$);

select t.connecter(t.id('alice'));
select t.vaut('le changement est effectif', $$select plan_code from public.abonnements where organisation_id = t.id('org_alice')$$, 'plus');
select t.vaut('et tracé au nom de l''administrateur',
  $$select count(*) from public.journal_audit where entite = 'abonnements' and action = 'modification' and user_id = t.id('bruno')$$, '1');
select t.refuse('Alice ne liste pas les comptes', $$select * from public.admin_organisations()$$, '42501');
select t.refuse('ni ne change une offre', $$select public.admin_changer_offre(t.id('org_alice'), 'pro', 'actif', null)$$, '42501');
select t.vaut('ni ne voit qui administre', $$select count(*) from public.administrateurs$$, '0');

-- Limite de l'offre gratuite -----------------------------------------------------------
select t.refuse('un compte ordinaire ne règle pas l''offre gratuite', $$select public.admin_changer_lots_gratuits(5)$$, '42501');
select t.connecter(t.id('bruno'));
select t.refuse('zéro logement gratuit', $$select public.admin_changer_lots_gratuits(0)$$, 'GF005');
select t.refuse('une limite démesurée', $$select public.admin_changer_lots_gratuits(51)$$, 'GF005');
select public.admin_changer_offre(t.id('org_alice'), 'gratuit', 'actif', null);
select public.admin_changer_lots_gratuits(3);
select t.vaut('l''administration porte l''offre gratuite à 3 logements', $$select lots_max from public.plans where code = 'gratuit'$$, '3');
select t.vaut('le changement est tracé, avant et après', $$select (details ->> 'avant') || ' vers ' || (details ->> 'apres') from public.admin_journal where action = 'lots_gratuits'$$, '2 vers 3');
select t.connecter(t.id('alice'));
select t.vaut('un compte gratuit voit sa nouvelle limite', $$select maximum from public.quota_lots(t.id('org_alice'))$$, '3');
select t.vaut('mais pas le journal de l''administration', $$select count(*) from public.admin_journal$$, '0');
insert into public.lots (organisation_id, designation) select t.id('org_alice'), 'Essai ' || g from generate_series(1, 3 - (select utilises from public.quota_lots(t.id('org_alice')))) g;
select t.refuse('au-delà de la nouvelle limite, l''ajout est refusé', $$insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'En trop')$$, 'GF001');
-- La limite baisse : rien n'est retiré, mais plus rien ne s'ajoute.
select t.connecter(t.id('bruno'));
select public.admin_changer_lots_gratuits(1);
select t.connecter(t.id('alice'));
select t.vaut('baisser la limite ne retire aucun logement', $$select count(*) from public.lots where organisation_id = t.id('org_alice') and not est_demo$$, '3');
select t.refuse('mais bloque tout nouvel ajout', $$insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'En trop')$$, 'GF001');

-- Retrait ----------------------------------------------------------------------------
select t.role('postgres');
select t.lignes('retrait d''un administrateur', $$select public.admin_retirer('bruno@exemple.test')$$, 1);
select t.connecter(t.id('bruno'));
select t.vaut('Bruno n''est plus administrateur', $$select public.est_admin_plateforme()$$, 'false');
