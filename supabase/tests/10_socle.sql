-- Lot 1 — socle : inscription, organisations, rôles, cloisonnement, offres et limite de lots.
select t.role('service_role');
select t.vaut('un profil est créé à l''inscription', 'select count(*) from public.profils', '5');

-- Création des comptes --------------------------------------------------------
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.vaut('Alice est propriétaire de son compte',
  $$select role from public.organisation_membres where organisation_id = t.id('org_alice')$$, 'proprietaire');
select t.vaut('un particulier démarre sur l''offre gratuite',
  $$select plan_code || '/' || statut from public.abonnements where organisation_id = t.id('org_alice')$$, 'gratuit/actif');
select t.refuse('un second compte gratuit pour la même personne',
  $$select public.creer_organisation('Alice bis', 'particulier')$$, 'compte gratuit');

select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'sci');

select t.connecter(t.id('chloe'));
insert into t.ids select 'org_chloe', public.creer_organisation('Agence Chloé', 'agence');
select t.vaut('une agence démarre sur l''offre Pro à l''essai',
  $$select plan_code || '/' || statut from public.abonnements where organisation_id = t.id('org_chloe')$$, 'pro/essai');
select t.vaut('l''essai dure 30 jours',
  $$select essai_fin - current_date from public.abonnements where organisation_id = t.id('org_chloe')$$, '30');

-- Limite de lots (cas du cahier des charges : 3e lot sur compte gratuit) --------
select t.connecter(t.id('alice'));
select t.lignes('1er et 2e lots sur compte gratuit',
  $$insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'Studio Lyon'), (t.id('org_alice'), 'T2 Villeurbanne')$$, 2);
select t.vaut('quota affiché', $$select utilises || '/' || maximum from public.quota_lots(t.id('org_alice'))$$, '2/2');
select t.refuse('3e lot sur compte gratuit',
  $$insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'Garage')$$, 'GF001');
select t.lignes('les données d''exemple ne comptent pas dans la limite',
  $$select public.charger_exemple(t.id('org_alice'))$$, 1);
select t.vaut('2 lots d''exemple chargés', $$select count(*) from public.lots where est_demo$$, '2');
select t.refuse('un lot ne peut pas être déclaré « exemple » depuis le navigateur',
  $$insert into public.lots (organisation_id, designation, est_demo) values (t.id('org_alice'), 'Faux exemple', true)$$, 'GF001');
select t.lignes('suppression de l''exemple', $$select public.supprimer_exemple(t.id('org_alice'))$$, 1);
select t.vaut('seuls les lots d''exemple sont supprimés', $$select count(*) from public.lots$$, '2');
select t.lignes('un lot vendu libère une place',
  $$update public.lots set statut = 'vendu' where designation = 'Studio Lyon'$$, 1);
select t.lignes('nouveau lot après la vente',
  $$insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'Garage')$$, 1);
select t.refuse('remettre en location le lot vendu dépasserait la limite',
  $$update public.lots set statut = 'vacant' where designation = 'Studio Lyon'$$, 'GF001');

-- L'offre ne se change pas depuis le navigateur ---------------------------------
select t.refuse('Alice ne peut pas changer son offre elle-même',
  $$update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice')$$);
select t.refuse('ni créer un abonnement', $$insert into public.abonnements (organisation_id, plan_code) values (t.id('org_alice'), 'pro')$$);
select t.vaut('fonction payante fermée en gratuit',
  $$select public.a_fonctionnalite(t.id('org_alice'), 'envois_automatiques')$$, 'false');
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
select t.connecter(t.id('alice'));
select t.lignes('offre Plus : le lot vendu peut revenir en location',
  $$update public.lots set statut = 'vacant' where designation = 'Studio Lyon'$$, 1);
select t.vaut('fonction payante ouverte en Plus',
  $$select public.a_fonctionnalite(t.id('org_alice'), 'envois_automatiques')$$, 'true');
select t.vaut('fonction Pro fermée en Plus', $$select public.a_fonctionnalite(t.id('org_alice'), 'mandats')$$, 'false');
select t.connecter(t.id('chloe'));
select t.vaut('fonction Pro ouverte pour l''agence', $$select public.a_fonctionnalite(t.id('org_chloe'), 'mandats')$$, 'true');
select t.vaut('fonction demandée pour le compte d''un autre',
  $$select public.a_fonctionnalite(t.id('org_alice'), 'envois_automatiques')$$, 'false');

-- Cloisonnement entre comptes ---------------------------------------------------
select t.connecter(t.id('bruno'));
select t.vaut('Bruno ne voit que son organisation', 'select count(*) from public.organisations', '1');
select t.vaut('Bruno ne voit aucun lot d''Alice', 'select count(*) from public.lots', '0');
select t.vaut('ni ses membres', $$select count(*) from public.organisation_membres where organisation_id = t.id('org_alice')$$, '0');
select t.vaut('ni son abonnement', $$select count(*) from public.abonnements where organisation_id = t.id('org_alice')$$, '0');
select t.vaut('ni son journal', $$select count(*) from public.journal_audit where organisation_id = t.id('org_alice')$$, '0');
select t.refuse('Bruno ne peut pas créer un lot chez Alice',
  $$insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'Intrus')$$);
select t.lignes('ni modifier un lot d''Alice', $$update public.lots set designation = 'Piraté'$$, 0);
select t.lignes('ni renommer l''organisation d''Alice',
  $$update public.organisations set nom = 'Piraté' where id = t.id('org_alice')$$, 0);
select t.refuse('ni s''inviter chez Alice',
  $$insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('bruno'), 'proprietaire')$$);
select t.role('anon');
select t.refuse('un visiteur non connecté ne lit aucune organisation', 'select count(*) from public.organisations');
select t.refuse('ni aucun lot', 'select count(*) from public.lots');
select t.refuse('ni ne crée de compte sans être connecté', $$select public.creer_organisation('Anonyme', 'particulier')$$);
select t.vaut('les offres sont publiques', 'select count(*) from public.plans', '3');

-- Rôles ---------------------------------------------------------------------------
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values
  (t.id('org_alice'), t.id('denis'), 'lecteur'), (t.id('org_alice'), t.id('emma'), 'locataire');
select t.connecter(t.id('denis'));
select t.vaut('le lecteur voit les lots', 'select count(*) from public.lots', '3');
select t.refuse('le lecteur ne crée pas de lot',
  $$insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'Cave')$$);
select t.lignes('ni n''en modifie', $$update public.lots set designation = 'Modifié'$$, 0);
select t.vaut('le lecteur ne voit pas le journal d''audit', 'select count(*) from public.journal_audit', '0');
select t.connecter(t.id('emma'));
select t.vaut('un locataire (espace en ligne) ne voit pas les lots du bailleur', 'select count(*) from public.lots', '0');
select t.vaut('ni l''équipe', 'select count(*) from public.organisation_membres where user_id <> t.id(''emma'')', '0');
select t.connecter(t.id('alice'));
select t.lignes('la propriétaire change le rôle d''un membre',
  $$update public.organisation_membres set role = 'gestionnaire' where user_id = t.id('denis')$$, 1);
select t.refuse('le dernier propriétaire ne peut pas quitter le compte',
  $$delete from public.organisation_membres where organisation_id = t.id('org_alice') and user_id = t.id('alice')$$, 'dernier propriétaire');
select t.refuse('ni se rétrograder',
  $$update public.organisation_membres set role = 'lecteur' where organisation_id = t.id('org_alice') and user_id = t.id('alice')$$, 'dernier propriétaire');
select t.connecter(t.id('denis'));
select t.lignes('le gestionnaire modifie un lot', $$update public.lots set ville = 'Lyon' where designation = 'Garage'$$, 1);
select t.lignes('mais ne gère pas l''équipe',
  $$update public.organisation_membres set role = 'proprietaire' where user_id = t.id('denis')$$, 0);

-- Journal d'audit -------------------------------------------------------------------
select t.connecter(t.id('alice'));
select t.vaut('la création d''un lot est journalisée',
  $$select count(*) from public.journal_audit where entite = 'lots' and action = 'creation' and user_id = t.id('alice')$$, '3');
select t.vaut('la modification par le gestionnaire aussi',
  $$select count(*) from public.journal_audit where entite = 'lots' and action = 'modification' and user_id = t.id('denis')$$, '1');
select t.refuse('le journal ne s''écrit pas à la main',
  $$insert into public.journal_audit (organisation_id, action, entite) values (t.id('org_alice'), 'creation', 'lots')$$);
select t.refuse('ni ne se modifie', $$update public.journal_audit set action = 'modification'$$);
select t.refuse('ni ne s''efface', $$delete from public.journal_audit$$);
