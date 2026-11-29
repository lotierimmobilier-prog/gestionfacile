-- Révision par l'ILC des baux commerciaux : aucune valeur préremplie, même calcul que l'IRL, pas de gel DPE.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
with l as (insert into public.lots (organisation_id, designation, dpe_classe) values (t.id('org_alice'), 'Boutique', 'G') returning id) insert into t.ids select 'lot_b', id from l;
insert into t.ids select 'bail_c', public.creer_location(t.id('org_alice'), t.id('lot_b'), '{"nom":"Café du Port"}', jsonb_build_object('type', 'commercial', 'date_debut', current_date - 400, 'loyer_cents', 100000));

select t.vaut('un bail commercial se révise par l''ILC, et sans valeur enregistrée rien n''est calculé', $$select ((public.simuler_revision(t.id('bail_c'), null))->>'code') || '/' || ((public.simuler_revision(t.id('bail_c'), null))->>'indice_code')$$, 'indice_manquant/ILC');
select t.vaut('et le message nomme l''ILC', $$select ((public.simuler_revision(t.id('bail_c'), 2))->>'message') like '%(ILC)%'$$, 'true');
select t.vaut('aucune valeur d''ILC n''est préremplie en base', $$select count(*) from public.indices where code = 'ILC'$$, '0');

select t.role('service_role');
insert into public.indices (code, zone, annee, trimestre, valeur, publie_le, source) values
  ('ILC', 'metropole', 2001, 2, 100.00, '2001-07-01', 'valeur d''essai'), ('ILC', 'metropole', 2002, 2, 103.00, '2002-07-01', 'valeur d''essai');
select t.connecter(t.id('alice'));
select t.vaut('avec les deux valeurs, le calcul est celui de l''IRL : loyer × nouveau ÷ ancien', $$select ((public.simuler_revision(t.id('bail_c'), 2))->>'nouveau_loyer_cents') || '/' || ((public.simuler_revision(t.id('bail_c'), 2))->>'indice_code')$$, '103000/ILC');
select t.vaut('un local commercial classé G n''est pas gelé', $$select (public.simuler_revision(t.id('bail_c'), 2))->>'code'$$, 'ok');
select t.vaut('la révision est à faire dans la liste du compte', $$select count(*) from public.revisions_a_faire where bail_id = t.id('bail_c')$$, '1');

select public.appliquer_revision(t.id('bail_c'), 2);
select t.vaut('la révision est gardée avec son indice', $$select indice_code || '/' || nouveau_loyer_cents from public.revisions where bail_id = t.id('bail_c')$$, 'ILC/103000');
select t.vaut('et le loyer du bail est mis à jour', $$select loyer_cents from public.baux where id = t.id('bail_c')$$, '103000');
