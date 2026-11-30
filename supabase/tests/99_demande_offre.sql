-- Demande d'offre : le titulaire choisit l'offre et le nombre de logements ; l'administration la voit.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'agence');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_alice'), t.id('denis'), 'gestionnaire');
select t.connecter(t.id('bruno'));
select t.refuse('un autre compte ne demande pas d''offre pour Alice', $$select public.demander_offre(t.id('org_alice'), 'plus', 5)$$, '42501');
select t.connecter(t.id('denis'));
select t.refuse('un gestionnaire non plus : seul le titulaire', $$select public.demander_offre(t.id('org_alice'), 'plus', 5)$$, '42501');
select t.connecter(t.id('alice'));
select t.refuse('un particulier ne demande pas l''offre des agences', $$select public.demander_offre(t.id('org_alice'), 'pro', 5)$$, 'GF005');
select t.refuse('ni l''offre gratuite', $$select public.demander_offre(t.id('org_alice'), 'gratuit', 5)$$, 'GF005');
select t.refuse('un nombre de logements absurde est refusé', $$select public.demander_offre(t.id('org_alice'), 'plus', 0)$$, 'GF005');
select public.demander_offre(t.id('org_alice'), 'plus', 12);
select t.vaut('la demande est enregistrée', $$select offre_souhaitee || '/' || lots_souhaites from public.abonnements where organisation_id = t.id('org_alice')$$, 'plus/12');
select t.vaut('l''offre du compte ne change pas', $$select plan_code from public.abonnements where organisation_id = t.id('org_alice')$$, 'gratuit');
select t.refuse('un utilisateur ordinaire ne lit pas les demandes', $$select * from public.admin_demandes_offre()$$, '42501');
select public.annuler_demande_offre(t.id('org_alice'));
select t.vaut('la demande s''annule', $$select count(*) from public.abonnements where organisation_id = t.id('org_alice') and offre_souhaitee is not null$$, '0');
select t.role('service_role');
select t.vaut('une seule clé étrangère abonnements → plans (sinon plans(*) devient ambigu et l''espace boucle)', $$select count(*) from pg_constraint where conrelid = 'public.abonnements'::regclass and confrelid = 'public.plans'::regclass$$, '1');

-- Le type du compte suit l'offre.
select t.role('service_role');
update public.abonnements set plan_code = 'pro' where organisation_id = t.id('org_alice');
select t.vaut('une offre Pro Agence fait un compte Agence', $$select type::text from public.organisations where id = t.id('org_alice')$$, 'agence');
select t.vaut('avec ses comptes de gérance', $$select count(*) from public.comptes where organisation_id = t.id('org_alice') and numero in ('404', '5121', '7061')$$, '3');
update public.abonnements set plan_code = 'gratuit' where organisation_id = t.id('org_alice');
select t.vaut('revenu à une offre gratuite, le compte redevient Particulier', $$select type::text from public.organisations where id = t.id('org_alice')$$, 'particulier');
select t.vaut('sans rien supprimer', $$select count(*) from public.comptes where organisation_id = t.id('org_alice') and numero = '404'$$, '1');
update public.abonnements set plan_code = 'pro' where organisation_id = t.id('org_alice');
select t.vaut('repasser en Pro ne recrée pas les comptes en double', $$select count(*) from public.comptes where organisation_id = t.id('org_alice') and numero = '404'$$, '1');
