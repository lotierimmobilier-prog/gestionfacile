-- Statuts cohérents : un bail terminé ne fige plus le propriétaire du logement (migration 20261127000075).
create function t.loc(p_lot text, p_debut date) returns uuid language sql as $$
  select public.creer_location(t.id('org_chloe'), t.id(p_lot), jsonb_build_object('nom', 'Locataire ' || p_lot),
    jsonb_build_object('type', 'vide', 'date_debut', p_debut, 'loyer_cents', 50000, 'charges_cents', 0, 'depot_garantie_cents', 0)) $$;
grant execute on all functions in schema t to authenticated;

select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('chloe'));
insert into t.ids select 'org_chloe', public.creer_organisation('Agence Chloé', 'agence');
insert into t.ids select 'prop', public.creer_proprietaire(t.id('org_chloe'), '{"civilite":"M.","prenom":"Paul","nom":"Dupont","email":"paul@exemple.test"}');
insert into t.ids select 'mandat_a', public.creer_mandat(t.id('prop'), current_date - 400, 7.00, 20.00);
insert into t.ids select 'mandat_b', public.creer_mandat(t.id('prop'), current_date - 100, 5.50, 20.00);
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_chloe'), 'Lot en cours'), (t.id('org_chloe'), 'Lot terminé'), (t.id('org_chloe'), 'Lot sortie future'), (t.id('org_chloe'), 'Lot libre') returning id, designation)
insert into t.ids select case designation when 'Lot en cours' then 'lot_cours' when 'Lot terminé' then 'lot_fini' when 'Lot sortie future' then 'lot_futur' else 'lot_libre' end, id from l;
select public.rattacher_lot(t.id('lot_cours'), t.id('mandat_a')), public.rattacher_lot(t.id('lot_fini'), t.id('mandat_a')),
       public.rattacher_lot(t.id('lot_futur'), t.id('mandat_a')), public.rattacher_lot(t.id('lot_libre'), t.id('mandat_a'));

insert into t.ids select 'bail_cours', t.loc('lot_cours', current_date - 90);
insert into t.ids select 'bail_fini', t.loc('lot_fini', current_date - 200);
select public.terminer_bail(t.id('bail_fini'), current_date - 20);
insert into t.ids select 'bail_futur', t.loc('lot_futur', current_date - 90);
select public.terminer_bail(t.id('bail_futur'), current_date + 30);

select t.vaut('le bail terminé est bien « terminé » et son logement vacant',
  $$select b.statut || '/' || l.statut from public.baux b join public.lots l on l.id = b.lot_id where b.id = t.id('bail_fini')$$, 'termine/vacant');
select t.role('postgres');
select t.vaut('bail actif sans date de sortie : en cours', $$select private.bail_en_cours('actif', null)$$, 'true');
select t.vaut('bail actif qui sort demain : en cours', $$select private.bail_en_cours('actif', current_date + 1)$$, 'true');
select t.vaut('bail actif qui sort aujourd''hui : encore en cours', $$select private.bail_en_cours('actif', current_date)$$, 'true');
select t.vaut('bail actif dont la sortie est passée : plus en cours', $$select private.bail_en_cours('actif', current_date - 1)$$, 'false');
select t.vaut('bail terminé : jamais en cours', $$select private.bail_en_cours('termine', current_date - 1)$$, 'false');

select t.connecter(t.id('chloe'));
-- Le scénario du bug : bail terminé, le propriétaire du logement peut changer.
select t.lignes('bail terminé : le logement change de mandat', $$select public.rattacher_lot(t.id('lot_fini'), t.id('mandat_b'))$$, 1);
select t.vaut('le nouveau mandat est bien enregistré', $$select (mandat_id = t.id('mandat_b'))::text from public.lots where id = t.id('lot_fini')$$, 'true');
-- Bail en cours : refus (comportement inchangé), y compris quand la sortie est seulement annoncée.
select t.refuse('bail en cours : le mandat ne change pas', $$select public.rattacher_lot(t.id('lot_cours'), t.id('mandat_b'))$$, 'GF040');
select t.refuse('bail dont la sortie est future : encore en cours, refus', $$select public.rattacher_lot(t.id('lot_futur'), t.id('mandat_b'))$$, 'GF040');
select t.vaut('le logement loué garde son mandat', $$select (mandat_id = t.id('mandat_a'))::text from public.lots where id = t.id('lot_cours')$$, 'true');
-- Inchangé : logement sans bail, mandat inconnu, autre compte.
select t.lignes('logement sans bail : rattachement libre', $$select public.rattacher_lot(t.id('lot_libre'), t.id('mandat_b'))$$, 1);
select t.refuse('mandat introuvable', $$select public.rattacher_lot(t.id('lot_libre'), gen_random_uuid())$$, 'GF040');
select t.connecter(t.id('alice'));
select t.refuse('un autre compte ne rattache rien', $$select public.rattacher_lot(t.id('lot_fini'), t.id('mandat_a'))$$);
select t.connecter(t.id('chloe'));

-- Retour arrière puis nouvelle application : migration, retour, migration (jouées par le propriétaire de la base).
select t.role('postgres');
\i retour/20261127000075_bail_en_cours_changement_proprietaire.sql
select t.connecter(t.id('chloe'));
select t.refuse('après retour arrière : le contrôle d''origine est rétabli (bail terminé = refus)', $$select public.rattacher_lot(t.id('lot_fini'), t.id('mandat_a'))$$, 'GF040');
select t.role('postgres');
select t.vaut('après retour arrière : la fonction d''aide a disparu', $$select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname = 'bail_en_cours'$$, '0');
\i migrations/20261127000075_bail_en_cours_changement_proprietaire.sql
select t.connecter(t.id('chloe'));
select t.lignes('après réapplication : le bail terminé ne bloque plus', $$select public.rattacher_lot(t.id('lot_fini'), t.id('mandat_a'))$$, 1);
select t.refuse('après réapplication : le bail en cours bloque toujours', $$select public.rattacher_lot(t.id('lot_cours'), t.id('mandat_b'))$$, 'GF040');
