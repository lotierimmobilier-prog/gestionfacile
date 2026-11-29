-- Équipe : invitation d'un collaborateur, offres payantes seulement, lien secret ET adresse invitée.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'lecteur');
select t.connecter(t.id('alice'));
insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'Lilas');

-- L'offre gratuite n'a pas d'équipe.
select t.refuse('l''offre gratuite ne permet pas d''inviter', $$select public.inviter_membre(t.id('org_alice'), 'chloe@exemple.test', 'gestionnaire')$$, 'GF150');
select t.role('service_role');
update public.abonnements set plan_code = 'plus', statut = 'actif' where organisation_id = t.id('org_alice');
select t.connecter(t.id('alice'));

-- Qui peut inviter, et quoi.
select t.refuse('un rôle de propriétaire ne se propose pas', $$select public.inviter_membre(t.id('org_alice'), 'chloe@exemple.test', 'proprietaire')$$, 'GF150');
select t.refuse('ni un rôle d''espace en ligne', $$select public.inviter_membre(t.id('org_alice'), 'chloe@exemple.test', 'locataire')$$, 'GF150');
select t.refuse('une adresse mal formée', $$select public.inviter_membre(t.id('org_alice'), 'chloe', 'lecteur')$$, 'GF150');
select t.refuse('un membre actuel ne s''invite pas', $$select public.inviter_membre(t.id('org_alice'), 'DENIS@exemple.test', 'lecteur')$$, 'GF150');
select t.connecter(t.id('denis'));
select t.refuse('un lecteur n''invite pas', $$select public.inviter_membre(t.id('org_alice'), 'chloe@exemple.test', 'lecteur')$$, '42501');
select t.connecter(t.id('bruno'));
select t.refuse('un autre compte n''invite pas chez Alice', $$select public.inviter_membre(t.id('org_alice'), 'chloe@exemple.test', 'lecteur')$$, '42501');

select t.connecter(t.id('alice'));
create temp table jetons (nom text, jeton text) on commit drop;
grant all on jetons to public;
insert into jetons select 'chloe', public.inviter_membre(t.id('org_alice'), ' Chloe@Exemple.test ', 'gestionnaire');
select t.vaut('le lien secret fait 64 caractères', $$select length(jeton) from jetons where nom = 'chloe'$$, '64');
select t.vaut('seule l''empreinte est gardée, l''adresse normalisée', $$select (jeton_empreinte <> (select jeton from jetons where nom = 'chloe'))::text || '/' || email from public.invitations$$, 'true/chloe@exemple.test');
select t.vaut('le propriétaire voit l''invitation en attente', $$select count(*) from public.invitations where accepte_le is null$$, '1');
select t.connecter(t.id('bruno'));
select t.vaut('un autre compte ne la voit pas', $$select count(*) from public.invitations$$, '0');
select t.connecter(t.id('denis'));
select t.vaut('le lecteur non plus', $$select count(*) from public.invitations$$, '0');

-- Réinviter la même adresse remplace l'invitation précédente.
select t.connecter(t.id('alice'));
insert into jetons select 'ancien', (select jeton from jetons where nom = 'chloe');
insert into jetons select 'chloe2', public.inviter_membre(t.id('org_alice'), 'chloe@exemple.test', 'comptable');
select t.vaut('une seule invitation reste en attente', $$select count(*) from public.invitations where accepte_le is null and revoque_le is null$$, '1');
select t.connecter(t.id('chloe'));
select t.refuse('l''ancien lien ne marche plus', $$select public.accepter_invitation((select jeton from jetons where nom = 'ancien'))$$, 'GF150');

-- La personne invitée : adresse correspondante, lien exact.
select t.vaut('un lien inconnu ne valide rien', $$select (public.lire_invitation(repeat('a', 64)))->>'valide'$$, 'false');
select t.vaut('la bonne personne voit le compte et le rôle', $$select ((public.lire_invitation((select jeton from jetons where nom = 'chloe2')))->>'organisation') || '/' || ((public.lire_invitation((select jeton from jetons where nom = 'chloe2')))->>'role')$$, 'Alice Test/comptable');
select t.connecter(t.id('emma'));
select t.vaut('une autre adresse ne voit pas le nom du compte', $$select ((public.lire_invitation((select jeton from jetons where nom = 'chloe2')))->>'correspond') || '/' || coalesce((public.lire_invitation((select jeton from jetons where nom = 'chloe2')))->>'organisation', '-')$$, 'false/-');
select t.refuse('une autre adresse ne peut pas accepter', $$select public.accepter_invitation((select jeton from jetons where nom = 'chloe2'))$$, 'GF150');
select t.vaut('et ne devient pas membre', $$select count(*) from public.organisation_membres where organisation_id = t.id('org_alice') and user_id = t.id('emma')$$, '0');

select t.connecter(t.id('chloe'));
select t.vaut('l''acceptation rend le compte rejoint', $$select (public.accepter_invitation((select jeton from jetons where nom = 'chloe2')) = t.id('org_alice'))::text$$, 'true');
select t.vaut('la personne est membre, avec le rôle proposé', $$select role::text from public.organisation_membres where organisation_id = t.id('org_alice') and user_id = t.id('chloe')$$, 'comptable');
select t.vaut('elle voit les données du compte', $$select count(*) from public.lots where organisation_id = t.id('org_alice')$$, '1');
select t.refuse('le lien ne sert qu''une fois', $$select public.accepter_invitation((select jeton from jetons where nom = 'chloe2'))$$, 'GF150');

-- Expiration, annulation, perte de l'offre.
select t.connecter(t.id('alice'));
insert into jetons select 'emma', public.inviter_membre(t.id('org_alice'), 'emma@exemple.test', 'lecteur');
select t.role('service_role');
update public.invitations set expire_le = now() - interval '1 minute' where email = 'emma@exemple.test';
select t.connecter(t.id('emma'));
select t.refuse('une invitation expirée ne s''accepte pas', $$select public.accepter_invitation((select jeton from jetons where nom = 'emma'))$$, 'GF150');
select t.connecter(t.id('alice'));
insert into jetons select 'emma2', public.inviter_membre(t.id('org_alice'), 'emma@exemple.test', 'lecteur');
select public.revoquer_invitation((select id from public.invitations where email = 'emma@exemple.test' and accepte_le is null and revoque_le is null));
select t.connecter(t.id('emma'));
select t.refuse('une invitation annulée ne s''accepte pas', $$select public.accepter_invitation((select jeton from jetons where nom = 'emma2'))$$, 'GF150');
select t.connecter(t.id('alice'));
insert into jetons select 'emma3', public.inviter_membre(t.id('org_alice'), 'emma@exemple.test', 'lecteur');
select t.role('service_role');
update public.abonnements set plan_code = 'gratuit' where organisation_id = t.id('org_alice');
select t.connecter(t.id('emma'));
select t.refuse('sans l''offre payante, personne de plus n''entre', $$select public.accepter_invitation((select jeton from jetons where nom = 'emma3'))$$, 'GF150');
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');

-- Gestion de l'équipe par le propriétaire.
select t.connecter(t.id('alice'));
select public.changer_role_membre(t.id('org_alice'), t.id('chloe'), 'lecteur');
select t.vaut('le propriétaire change le rôle d''un membre', $$select role::text from public.organisation_membres where user_id = t.id('chloe') and organisation_id = t.id('org_alice')$$, 'lecteur');
select t.refuse('jamais vers « propriétaire »', $$select public.changer_role_membre(t.id('org_alice'), t.id('chloe'), 'proprietaire')$$, 'GF150');
select t.refuse('le rôle du propriétaire ne se change pas ici', $$select public.changer_role_membre(t.id('org_alice'), t.id('alice'), 'lecteur')$$, 'GF150');
select t.connecter(t.id('chloe'));
select t.refuse('un membre ne change pas les rôles', $$select public.changer_role_membre(t.id('org_alice'), t.id('chloe'), 'gestionnaire')$$, '42501');
select t.connecter(t.id('alice'));
delete from public.organisation_membres where organisation_id = t.id('org_alice') and user_id = t.id('chloe');
select t.vaut('le propriétaire retire un membre', $$select count(*) from public.organisation_membres where organisation_id = t.id('org_alice') and user_id = t.id('chloe')$$, '0');
select t.refuse('mais pas le dernier propriétaire', $$delete from public.organisation_membres where organisation_id = t.id('org_alice') and user_id = t.id('alice')$$, 'GF003');
