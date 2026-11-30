-- Lot D (CRG) : génération en lot pour une période (sans doublon), suivi des envois aux propriétaires, cloisonnement.
create function t.loc(p_lot text, p_debut date, p_loyer int, p_charges int) returns uuid language sql as $$
  select public.creer_location(t.id('org_chloe'), t.id(p_lot), jsonb_build_object('nom', 'Locataire ' || p_lot),
    jsonb_build_object('type', 'vide', 'date_debut', p_debut, 'loyer_cents', p_loyer, 'charges_cents', p_charges, 'depot_garantie_cents', p_loyer)) $$;
create function t.mois(p int) returns date language sql stable as $$ select (date_trunc('month', current_date) + make_interval(months => p))::date $$;
grant execute on all functions in schema t to authenticated;

select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('chloe'));
insert into t.ids select 'org_chloe', public.creer_organisation('Agence Chloé', 'agence');
select t.role('service_role');
insert into public.organisation_membres (organisation_id, user_id, role) values (t.id('org_chloe'), t.id('denis'), 'lecteur');

select t.connecter(t.id('chloe'));
insert into t.ids select 'p1', public.creer_proprietaire(t.id('org_chloe'), '{"prenom":"Paul","nom":"Dupont","email":"paul@exemple.test"}');
insert into t.ids select 'p2', public.creer_proprietaire(t.id('org_chloe'), '{"prenom":"Marie","nom":"Durand"}');   -- sans adresse e-mail
insert into t.ids select 'm1', public.creer_mandat_avec_options(t.id('p1'), current_date - 500, 7, 20, 'hors_charges', 'agence');
insert into t.ids select 'm2', public.creer_mandat_avec_options(t.id('p2'), current_date - 500, 5, 20, 'charges_comprises', 'proprietaire');
insert into t.ids select 'm3', public.creer_mandat_avec_options(t.id('p1'), current_date - 500, 6, 20, 'charges_comprises', null);
insert into t.ids select 'm4', public.creer_mandat_avec_options(t.id('p2'), current_date - 500, 8, 20, 'charges_comprises', null);
insert into t.ids select 'm5', public.creer_mandat_avec_options(t.id('p1'), current_date + 400, 7, 20, 'charges_comprises', null);   -- commence après la période
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_chloe'), 'Lot 1'), (t.id('org_chloe'), 'Lot 2'), (t.id('org_chloe'), 'Lot 3'), (t.id('org_chloe'), 'Lot 4') returning id, designation)
insert into t.ids select 'lot_' || right(designation, 1), id from l;
select public.rattacher_lot(t.id('lot_1'), t.id('m1')), public.rattacher_lot(t.id('lot_2'), t.id('m2')),
       public.rattacher_lot(t.id('lot_3'), t.id('m3')), public.rattacher_lot(t.id('lot_4'), t.id('m4'));
insert into t.ids select 'b1', t.loc('lot_1', t.mois(-1), 80000, 6000);
insert into t.ids select 'b2', t.loc('lot_2', t.mois(-1), 50000, 0);
insert into t.ids select 'b3', t.loc('lot_3', t.mois(-1), 40000, 0);   -- aucun paiement : sans mouvement
insert into t.ids select 'b4', t.loc('lot_4', t.mois(-1), 30000, 0);
select public.enregistrer_paiement(t.id('b1'), 86000, t.mois(-1) + 2, 'virement', 'locataire', null);
select public.enregistrer_paiement(t.id('b2'), 50000, t.mois(-1) + 3, 'virement', 'locataire', null);
select public.enregistrer_paiement(t.id('b4'), 30000, t.mois(-1) + 4, 'virement', 'locataire', null);
-- Le mandat 4 a déjà son compte rendu de la période.
insert into t.ids select 'crg_m4', public.valider_crg(t.id('m4'), t.mois(-1), t.mois(0) - 1);

-- Aperçu : les mandats concernés et l'issue prévue --------------------------------------------------------------------------------
select t.vaut('aperçu : 4 mandats concernés (le 5e commence après la période), dans l''ordre du registre',
  $$select string_agg((m ->> 'numero') || ':' || (m ->> 'statut'), ' ' order by (m ->> 'numero')::int)
      from jsonb_array_elements(public.apercu_crg_lot(t.id('org_chloe'), t.mois(-1), t.mois(0) - 1) -> 'mandats') m$$,
  '1:a_generer 2:a_generer 3:sans_mouvement 4:deja');
select t.vaut('aperçu : le montant prévu est donné, et le CRG déjà établi est signalé',
  $$select (select (m ->> 'honoraires_ht_cents') from jsonb_array_elements(a -> 'mandats') m where m ->> 'numero' = '1') || '/'
        || (select (m ->> 'crg_numero') from jsonb_array_elements(a -> 'mandats') m where m ->> 'numero' = '4')
      from public.apercu_crg_lot(t.id('org_chloe'), t.mois(-1), t.mois(0) - 1) a$$, '5600/1');
select t.vaut('aperçu : une période qui n''en couvre qu''une partie compte comme déjà couverte',
  $$select (m ->> 'statut') from jsonb_array_elements(public.apercu_crg_lot(t.id('org_chloe'), t.mois(-1) + 15, t.mois(0) + 3) -> 'mandats') m where m ->> 'numero' = '4'$$, 'deja');
select t.refuse('aperçu : période à l''envers', $$select public.apercu_crg_lot(t.id('org_chloe'), t.mois(0), t.mois(-1))$$, 'GF362');
select t.vaut('l''aperçu n''écrit rien', $$select count(*) from public.crg$$, '1');

-- Génération en lot -------------------------------------------------------------------------------------------------------------------
select t.vaut('génération : 2 générés, 1 déjà établi (ignoré), 1 sans mouvement, aucun échec',
  $$select jsonb_array_length(r -> 'generes') || '/' || jsonb_array_length(r -> 'deja') || '/' || jsonb_array_length(r -> 'sans_mouvement') || '/' || jsonb_array_length(r -> 'echecs')
      from (select public.generer_crg_lot(t.id('org_chloe'), t.mois(-1), t.mois(0) - 1) r) x$$, '2/1/1/0');
select t.vaut('3 comptes rendus valides pour la période, numérotés sans trou', $$select count(*) || '/' || max(numero) from public.crg where statut = 'valide'$$, '3/3');
select t.vaut('chaque CRG généré garde la base de son mandat',
  $$select string_agg(ma.numero || ':' || c.base_honoraires, ' ' order by ma.numero) from public.crg c join public.mandats ma on ma.id = c.mandat_id$$,
  '1:hors_charges 2:charges_comprises 4:charges_comprises');
select t.vaut('mandat 1 hors charges : honoraires 7 % de 800 € = 56 € (et non de 860 €)', $$select c.honoraires_ht_cents from public.crg c join public.mandats ma on ma.id = c.mandat_id where ma.numero = 1$$, '5600');
select t.vaut('mandat 2 : honoraires 5 % de 500 € = 25 €, dépôt non précisé à l''émission si le mandat ne le dit pas',
  $$select c.honoraires_ht_cents || '/' || c.depot_garantie_detenteur from public.crg c join public.mandats ma on ma.id = c.mandat_id where ma.numero = 2$$, '2500/proprietaire');
select t.vaut('les honoraires sont comptabilisés pour chaque CRG généré : 56 + 25 + 24 = 105 €', $$select -solde_cents from public.soldes_comptes where numero = '7061'$$, '10500');
select t.vaut('seconde génération de la même période : plus rien à créer, 3 déjà établis, aucun doublon',
  $$select jsonb_array_length(r -> 'generes') || '/' || jsonb_array_length(r -> 'deja') || '/' || jsonb_array_length(r -> 'sans_mouvement')
      from (select public.generer_crg_lot(t.id('org_chloe'), t.mois(-1), t.mois(0) - 1) r) x$$, '0/3/1');
select t.vaut('toujours 3 comptes rendus', $$select count(*) from public.crg$$, '3');
select t.vaut('période décalée qui chevauche : tout est ignoré et signalé, rien n''est créé',
  $$select jsonb_array_length(r -> 'generes') || '/' || jsonb_array_length(r -> 'deja') from (select public.generer_crg_lot(t.id('org_chloe'), t.mois(-1) + 10, t.mois(0) + 5) r) x$$, '0/3');
select t.vaut('aucun doublon par mandat et par période', $$select count(*) from (select mandat_id from public.crg where statut = 'valide' group by mandat_id having count(*) > 1) d$$, '0');
select t.vaut('sur demande, le mandat sans mouvement reçoit aussi son compte rendu (à zéro)',
  $$select jsonb_array_length(r -> 'generes') from (select public.generer_crg_lot(t.id('org_chloe'), t.mois(-1), t.mois(0) - 1, true) r) x$$, '1');
select t.vaut('ce CRG est à zéro', $$select c.encaisse_cents || '/' || c.honoraires_ht_cents || '/' || c.reversement_cents from public.crg c join public.mandats ma on ma.id = c.mandat_id where ma.numero = 3$$, '0/0/0');

-- Un échec n'arrête pas les autres : période clôturée --------------------------------------------------------------------------------------
select public.enregistrer_paiement(t.id('b1'), 86000, current_date, 'virement', 'locataire', null);
select public.enregistrer_paiement(t.id('b2'), 50000, current_date, 'virement', 'locataire', null);
insert into t.ids select 'dep', public.enregistrer_depense(t.id('org_chloe'), t.id('lot_4'), current_date, 'Réparation', 'Plombier', 20000, 'travaux');
select t.role('service_role');
update public.periodes set statut = 'cloturee', cloturee_le = now() where organisation_id = t.id('org_chloe') and current_date between debut and fin;
select t.connecter(t.id('chloe'));
select t.vaut('période comptable clôturée : le mandat avec honoraires échoue, celui qui n''a que des dépenses est généré, le message est clair',
  $$select jsonb_array_length(r -> 'generes') || '/' || jsonb_array_length(r -> 'echecs') || '/' || (r -> 'echecs' -> 0 ->> 'message' like 'La période du % est clôturée.')
      from (select public.generer_crg_lot(t.id('org_chloe'), t.mois(0), current_date) r) x$$, '1/2/true');
select t.vaut('le mandat en échec n''a pas de CRG sur cette période et la numérotation n''a pas sauté',
  $$select count(*) || '/' || max(numero) from public.crg where periode_debut = t.mois(0)$$, '1/5');

select t.role('service_role');
update public.periodes set statut = 'ouverte', cloturee_le = null where organisation_id = t.id('org_chloe');
select t.connecter(t.id('chloe'));

-- Suivi des envois ----------------------------------------------------------------------------------------------------------------------------
select t.vaut('un CRG validé sans envoi est « à envoyer »', $$select statut_envoi from public.crg_envoi_etat where crg_id = t.id('crg_m4')$$, 'a_envoyer');
select t.lignes('envoi réussi tracé', $$select public.tracer_envoi_crg(t.id('crg_m4'), 'Paul@Exemple.test', 'envoye', true)$$, 1);
select t.vaut('le CRG passe à « envoyé », avec le destinataire en minuscules',
  $$select statut_envoi || '/' || envoye_a || '/' || (envoye_le is not null) from public.crg_envoi_etat where crg_id = t.id('crg_m4')$$, 'envoye/paul@exemple.test/true');
insert into t.ids select 'crg_m1', c.id from public.crg c join public.mandats ma on ma.id = c.mandat_id where ma.numero = 1 and c.periode_debut = t.mois(-1);
select public.tracer_envoi_crg(t.id('crg_m1'), 'paul@exemple.test', 'echec', true);
select t.vaut('un envoi en échec reste à traiter', $$select statut_envoi from public.crg_envoi_etat where crg_id = t.id('crg_m1')$$, 'echec');
select public.tracer_envoi_crg(t.id('crg_m1'), 'paul@exemple.test', 'envoye', true);
select t.vaut('puis réussi au second essai : « envoyé », et les deux tentatives sont gardées',
  $$select (select statut_envoi from public.crg_envoi_etat where crg_id = t.id('crg_m1')) || '/' || (select count(*) from public.crg_envois where crg_id = t.id('crg_m1'))$$, 'envoye/2');
insert into t.ids select 'crg_m2', c.id from public.crg c join public.mandats ma on ma.id = c.mandat_id where ma.numero = 2 and c.periode_debut = t.mois(-1);
select public.tracer_envoi_crg(t.id('crg_m2'), null, 'sans_adresse', false);
select t.vaut('propriétaire sans adresse : tracé, et le CRG reste à envoyer',
  $$select statut_envoi || '/' || (select count(*) from public.crg_envois where crg_id = t.id('crg_m2') and destinataire is null) from public.crg_envoi_etat where crg_id = t.id('crg_m2')$$, 'sans_adresse/1');
select t.vaut('récapitulatif des CRG de la période : 2 envoyés, 1 sans adresse, 1 sans envoi',
  $$select count(*) filter (where e.statut_envoi = 'envoye') || '/' || count(*) filter (where e.statut_envoi = 'sans_adresse') || '/' || count(*) filter (where e.statut_envoi = 'a_envoyer')
      from public.crg c join public.crg_envoi_etat e on e.crg_id = c.id where c.periode_debut = t.mois(-1)$$, '2/1/1');
select t.refuse('une adresse qui n''en est pas une', $$select public.tracer_envoi_crg(t.id('crg_m2'), 'pas-une-adresse', 'envoye', false)$$, 'GF363');
select t.refuse('un état inconnu', $$select public.tracer_envoi_crg(t.id('crg_m2'), 'a@b.fr', 'perdu', false)$$, 'GF363');
select t.refuse('un envoi sans destinataire qui prétend être réussi', $$select public.tracer_envoi_crg(t.id('crg_m2'), null, 'envoye', false)$$, 'GF363');
select public.annuler_crg(t.id('crg_m2'));
select t.refuse('un CRG annulé ne s''envoie pas', $$select public.tracer_envoi_crg(t.id('crg_m2'), 'marie@exemple.test', 'envoye', false)$$, 'GF363');
select t.refuse('une trace d''envoi ne se modifie pas', $$update public.crg_envois set statut = 'echec'$$);
select t.refuse('ni ne se supprime', $$delete from public.crg_envois$$);
select t.vaut('les envois sont journalisés', $$select count(*) from public.journal_audit where entite = 'crg_envois' and action = 'creation'$$, '4');

-- Espace du propriétaire : la base des honoraires est annoncée --------------------------------------------------
select t.role('service_role');
update public.abonnements set plan_code = 'pro', statut = 'actif' where organisation_id = t.id('org_chloe');
select t.connecter(t.id('chloe'));
create temp table jetons (nom text, jeton text) on commit drop;
grant all on jetons to public;
insert into jetons select 'p1', public.creer_acces_proprietaire(t.id('p1'));
select t.role('anon');
select t.vaut('l''espace du propriétaire affiche la base de chaque mandat',
  $$select string_agg(m ->> 'numero' || ':' || (m ->> 'base_honoraires'), ' ' order by (m ->> 'numero')::int)
      from jsonb_array_elements((public.espace_proprietaire((select jeton from jetons where nom = 'p1'))) -> 'mandats') m$$, '1:hors_charges 3:charges_comprises 5:charges_comprises');
select t.vaut('et les CRG émis y figurent dès qu''un lien est actif (les deux de Paul ; ceux de l''autre propriétaire n''y sont pas)',
  $$select jsonb_array_length((public.espace_proprietaire((select jeton from jetons where nom = 'p1'))) -> 'crg')$$, '2');

-- Cloisonnement et rôles ----------------------------------------------------------------------------------------------------------------------
select t.connecter(t.id('alice'));
select t.refuse('un autre compte ne voit pas l''aperçu de l''agence', $$select public.apercu_crg_lot(t.id('org_chloe'), t.mois(-1), t.mois(0) - 1)$$, '42501');
select t.refuse('ne génère pas ses CRG', $$select public.generer_crg_lot(t.id('org_chloe'), t.mois(-1), t.mois(0) - 1)$$, '42501');
select t.refuse('ne trace pas d''envoi', $$select public.tracer_envoi_crg(t.id('crg_m4'), 'a@b.fr', 'envoye', false)$$, '42501');
select t.vaut('ne voit ni les envois ni leur état', $$select (select count(*) from public.crg_envois) + (select count(*) from public.crg_envoi_etat)$$, '0');
select t.refuse('un particulier n''a pas la fonction CRG en lot', $$select public.apercu_crg_lot(t.id('org_alice'), t.mois(-1), t.mois(0) - 1)$$, 'GF004');
select t.connecter(t.id('denis'));
select t.vaut('le lecteur consulte l''aperçu', $$select jsonb_array_length(public.apercu_crg_lot(t.id('org_chloe'), t.mois(-1), t.mois(0) - 1) -> 'mandats')$$, '4');
select t.refuse('mais ne génère rien', $$select public.generer_crg_lot(t.id('org_chloe'), t.mois(-1), t.mois(0) - 1)$$, '42501');
select t.refuse('et ne trace pas d''envoi', $$select public.tracer_envoi_crg(t.id('crg_m4'), 'a@b.fr', 'envoye', false)$$, '42501');
select t.vaut('il voit l''état des envois', $$select count(*) from public.crg_envoi_etat$$, '5');
