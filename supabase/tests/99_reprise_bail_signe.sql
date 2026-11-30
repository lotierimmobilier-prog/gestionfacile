-- Reprise complète d'un bail signé avec Signabail : logement, locataires, location, journal ; garde-fous.
create or replace function t.recoit(p_id text, p_adresse text, p_noms text) returns jsonb
language sql as $$
  select public.recevoir_document_liaison(p_id, 'signabail', 'bail.signe', 'alice@exemple.test', 'ws-1', 'Document ' || p_id || '.pdf', p_adresse, '69003',
    (select coalesce(jsonb_agg(jsonb_build_object('nom', n)), '[]'::jsonb) from unnest(string_to_array(p_noms, ',')) n), 'JVBERi0xLjQK', repeat('a', 64))
$$;
create or replace function t.reprend(p_id text, p_reprise jsonb) returns jsonb
language sql as $$ select public.reprendre_bail_signe((select document_id from public.liaison_documents where message_id = p_id), p_reprise) $$;
grant execute on function t.recoit(text, text, text), t.reprend(text, jsonb) to public;
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
select t.connecter(t.id('alice'));
select set_config('t.code', public.creer_code_liaison(t.id('org_alice'), 'signabail'), false);
select public.regler_liaison(t.id('org_alice'), true, false, false);
insert into public.lots (organisation_id, designation, adresse, code_postal, ville) values (t.id('org_alice'), 'Vide', '8 impasse du Pont', '69003', 'Lyon');
select t.role('service_role');
select (public.relier_compte_liaison('signabail', current_setting('t.code'), 'ws-1')) ->> 'statut';

-- Un logement inconnu : créé avec sa référence fiscale, puis la location et ses locataires.
select t.recoit('r1', '12 rue des Lilas', 'Durand');
select t.vaut('le logement et la location sont repris', $$select t.reprend('r1', jsonb_build_object(
  'logement', jsonb_build_object('adresse', '12 rue des Lilas', 'code_postal', '69003', 'ville', 'Lyon', 'type', 'appartement', 'surface_m2', 41.5, 'nb_pieces', 2, 'reference_fiscale', 'ab 123456 7890', 'dpe_classe', 'C'),
  'locataires', jsonb_build_array(jsonb_build_object('prenom', 'Camille', 'nom', 'Durand', 'email', 'c@exemple.test'), jsonb_build_object('prenom', 'Jean', 'nom', 'Durand')),
  'bail', jsonb_build_object('type', 'vide', 'date_debut', current_date, 'loyer_cents', 65000, 'charges_cents', 5000, 'depot_garantie_cents', 65000)))->>'reprise'$$, 'complete');
select t.vaut('référence fiscale normalisée', $$select reference_fiscale from public.lots where adresse = '12 rue des Lilas'$$, 'AB1234567890');
select t.vaut('deux locataires sur le bail', $$select count(*) from public.bail_parties bp join public.baux b on b.id = bp.bail_id join public.lots l on l.id = b.lot_id where l.adresse = '12 rue des Lilas'$$, '2');
select t.vaut('loyer et dépôt repris', $$select loyer_cents || '/' || depot_garantie_cents from public.baux b join public.lots l on l.id = b.lot_id where l.adresse = '12 rue des Lilas'$$, '65000/65000');
select t.vaut('le PDF est rattaché à la location', $$select (bail_id is not null) from public.documents where nom = 'Document r1.pdf'$$, 'true');
select t.vaut('le journal le dit', $$select reprise || '/' || rattache_a from public.liaison_documents where message_id = 'r1'$$, 'complete/location');

-- Une location déjà en cours n'est jamais remplacée.
select t.recoit('r2', '12 rue des Lilas', 'Autre');
select t.vaut('location en cours : rien n''est remplacé', $$select t.reprend('r2', jsonb_build_object('logement', jsonb_build_object('adresse', '12 rue des Lilas'), 'locataires', jsonb_build_array(jsonb_build_object('nom', 'Autre')),
  'bail', jsonb_build_object('type', 'vide', 'date_debut', current_date, 'loyer_cents', 1000)))->>'reprise'$$, 'partielle');
select t.vaut('un seul bail actif', $$select count(*) from public.baux where statut = 'actif'$$, '1');

-- Logement existant : seuls les champs vides sont complétés.
select t.recoit('r3', '8 impasse du Pont', 'Petit');
select t.vaut('complète un logement existant', $$select t.reprend('r3', jsonb_build_object('logement', jsonb_build_object('adresse', '8 impasse du Pont', 'surface_m2', 30, 'reference_fiscale', 'ZZ12345678'),
  'locataires', jsonb_build_array(jsonb_build_object('nom', 'Petit')), 'bail', jsonb_build_object('type', 'meuble', 'date_debut', current_date + 10, 'loyer_cents', 40000)))->>'reprise'$$, 'complete');
select t.vaut('surface et référence ajoutées', $$select surface_m2 || '/' || reference_fiscale from public.lots where adresse = '8 impasse du Pont'$$, '30.00/ZZ12345678');
select t.recoit('r4', '8 impasse du Pont', 'Petit');
select t.vaut('une surface existante n''est jamais écrasée', $$select t.reprend('r4', jsonb_build_object('logement', jsonb_build_object('adresse', '8 impasse du Pont', 'surface_m2', 99, 'reference_fiscale', 'YY99999999')))->>'reprise'$$, 'partielle');
select t.vaut('valeurs inchangées', $$select surface_m2 || '/' || reference_fiscale from public.lots where adresse = '8 impasse du Pont'$$, '30.00/ZZ12345678');

-- Garde-fous : début trop ancien, loyer illisible.
select t.recoit('r5', '5 avenue Foch', 'Martin');
select t.vaut('début trop ancien : logement créé, pas de location', $$select t.reprend('r5', jsonb_build_object('logement', jsonb_build_object('adresse', '5 avenue Foch', 'code_postal', '69003'), 'locataires', jsonb_build_array(jsonb_build_object('nom', 'Martin')),
  'bail', jsonb_build_object('type', 'vide', 'date_debut', current_date - 200, 'loyer_cents', 50000)))->>'reprise'$$, 'partielle');
select t.vaut('aucune location créée', $$select count(*) from public.baux b join public.lots l on l.id = b.lot_id where l.adresse = '5 avenue Foch'$$, '0');
select t.refuse('un document étranger à la liaison est refusé', $$select public.reprendre_bail_signe(gen_random_uuid(), '{}')$$, 'GF140');
select t.connecter(t.id('alice'));
select t.refuse('un utilisateur ne peut pas appeler la reprise', $$select public.reprendre_bail_signe(gen_random_uuid(), '{}')$$, '42501');
