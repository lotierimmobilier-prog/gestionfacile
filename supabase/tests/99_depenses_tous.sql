-- Dépense « Tous » : répartie à la lecture entre les logements actifs (prix d'achat, surface ou parts égales), somme exacte, rien de réécrit.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
select t.connecter(t.id('alice'));
-- Trois logements (A, B, C par ordre alphabétique) ; C sera vendu, B sera acheté après la dépense.
insert into public.lots (organisation_id, designation, statut, prix_achat_cents, surface_m2) values
  (t.id('org_alice'), 'A Lilas', 'vacant', 10000000, 50), (t.id('org_alice'), 'B Tilleul', 'vacant', 20000000, 30), (t.id('org_alice'), 'C Ormes', 'vacant', 5000000, 20);
create temp table an on commit drop as select extract(year from current_date)::int as n;
grant select on an to public;

-- Taxe foncière de 800 € saisie pour « Tous » : la ligne de la table n'est pas réécrite.
select public.enregistrer_depense(t.id('org_alice'), null, make_date((select n from an), 1, 15), 'Taxe foncière', null, 80000, 'taxe_fonciere');
select t.vaut('la dépense reste saisie sans logement', $$select count(*) from public.depenses where lot_id is null$$, '1');
-- Prix d'achat 10 M / 20 M / 5 M → 80 000 × 10/35 = 22 857, × 20/35 = 45 714, × 5/35 = 11 428 ; le reste (1) au premier.
select t.vaut('prorata du prix d''achat, reste d''arrondi au premier logement', $$select string_agg(l.designation || '=' || r.montant_cents, ' ' order by l.designation)
  from public.depenses_reparties(t.id('org_alice'), make_date((select n from an), 1, 1), make_date((select n from an), 12, 31)) r join public.lots l on l.id = r.lot_id$$, 'A Lilas=22858 B Tilleul=45714 C Ormes=11428');
select t.vaut('la somme des parts est exactement le montant', $$select sum(montant_cents) from public.depenses_reparties(t.id('org_alice'), make_date((select n from an), 1, 1), make_date((select n from an), 12, 31))$$, '80000');
-- Le logement C est vendu : il sort des logements concernés.
update public.lots set statut = 'vendu' where designation = 'C Ormes';
select t.vaut('un logement vendu ne reçoit plus de part (1/3 et 2/3)', $$select string_agg(l.designation || '=' || r.montant_cents, ' ' order by l.designation)
  from public.depenses_reparties(t.id('org_alice'), make_date((select n from an), 1, 1), make_date((select n from an), 12, 31)) r join public.lots l on l.id = r.lot_id$$, 'A Lilas=26667 B Tilleul=53333');
-- Un prix d'achat manquant : on passe à la surface (50 / 30).
update public.lots set prix_achat_cents = null where designation = 'B Tilleul';
select t.vaut('prix incomplet : prorata de la surface', $$select string_agg(l.designation || '=' || r.montant_cents, ' ' order by l.designation)
  from public.depenses_reparties(t.id('org_alice'), make_date((select n from an), 1, 1), make_date((select n from an), 12, 31)) r join public.lots l on l.id = r.lot_id$$, 'A Lilas=50000 B Tilleul=30000');
-- Ni prix ni surface : parts égales, le centime impair au premier.
update public.lots set surface_m2 = null where designation = 'B Tilleul';
select public.enregistrer_depense(t.id('org_alice'), null, make_date((select n from an), 1, 20), 'Assurance', null, 10001, 'assurance');
select t.vaut('parts égales, le centime impair au premier', $$select string_agg(l.designation || '=' || r.montant_cents, ' ' order by l.designation)
  from public.depenses_reparties(t.id('org_alice'), make_date((select n from an), 1, 20), make_date((select n from an), 1, 20)) r join public.lots l on l.id = r.lot_id$$, 'A Lilas=5001 B Tilleul=5000');
-- Un logement acheté après la dépense n'en porte pas.
select public.enregistrer_depense(t.id('org_alice'), null, make_date((select n from an), 1, 25), 'Peinture', null, 3000, 'travaux');
update public.lots set date_achat = make_date((select n from an), 6, 1) where designation = 'B Tilleul';
select t.vaut('un logement acheté plus tard ne porte pas la dépense', $$select string_agg(l.designation || '=' || r.montant_cents, ' ' order by l.designation)
  from public.depenses_reparties(t.id('org_alice'), make_date((select n from an), 1, 25), make_date((select n from an), 1, 25)) r join public.lots l on l.id = r.lot_id$$, 'A Lilas=3000');
update public.lots set date_achat = null where designation = 'B Tilleul';

-- Bilan : la taxe foncière entre dans les calculs de chaque logement (ligne 227 de la 2044) ; plus rien n'est « sans logement ».
-- A porte déjà une dépense qui lui est propre (1 000 € de travaux) : les parts s'ajoutent, elles ne la remplacent pas.
select public.enregistrer_depense(t.id('org_alice'), (select id from public.lots where designation = 'A Lilas'), make_date((select n from an), 2, 1), 'Réparation', null, 100000, 'travaux');
create temp table bc on commit drop as select public.bilan_annuel_complet(t.id('org_alice'), (select n from an)) as k;
grant select on bc to public;
select t.vaut('les deux logements actifs portent la taxe foncière (parts égales : ni prix ni surface chez B)', $$select string_agg((x ->> 'designation') || '=' || (x -> 'depenses' ->> 'taxe_fonciere'), ' ' order by x ->> 'designation') from bc, jsonb_array_elements(k -> 'lots') x$$, 'A Lilas=40000 B Tilleul=40000');
select t.vaut('les parts s''ajoutent à la dépense propre du logement', $$select x -> 'depenses' ->> 'travaux' from bc, jsonb_array_elements(k -> 'lots') x where x ->> 'designation' = 'A Lilas'$$, '101500');
select t.vaut('plus aucune dépense sans logement', $$select k ->> 'depenses_sans_logement' from bc$$, '{}');
select t.vaut('le total des dépenses du bilan est celui des dépenses saisies', $$select sum(e.v::bigint) from bc, jsonb_array_elements(k -> 'lots') x, jsonb_each_text(x -> 'depenses') e(c, v)$$, '193001');
select t.vaut('la part répartie est indiquée', $$select x ->> 'reparties_cents' from bc, jsonb_array_elements(k -> 'lots') x where x ->> 'designation' = 'A Lilas'$$, '46501');
select t.vaut('un logement sans loyer apparaît avec sa seule part', $$select x ->> 'loyers_cents' from bc, jsonb_array_elements(k -> 'lots') x where x ->> 'designation' = 'B Tilleul'$$, '0');
select t.vaut('la fonction d''origine ne répartit pas', $$select public.bilan_annuel(t.id('org_alice'), (select n from an)) -> 'depenses_sans_logement' ->> 'taxe_fonciere'$$, '80000');

-- Aucun logement actif : la dépense reste sans logement précisé (elle n'est pas perdue).
update public.lots set statut = 'perdu' where organisation_id = t.id('org_alice');
select t.vaut('sans logement actif, la dépense reste à part', $$select public.bilan_annuel_complet(t.id('org_alice'), (select n from an)) -> 'depenses_sans_logement' ->> 'taxe_fonciere'$$, '80000');
select t.vaut('et reste sans logement dans la lecture mensuelle', $$select count(*) from public.depenses_reparties(t.id('org_alice'), make_date((select n from an), 1, 1), make_date((select n from an), 12, 31)) where lot_id is null$$, '3');

-- Cloisonnement : un autre compte ne lit pas.
select t.connecter(t.id('bruno'));
select t.refuse('un autre compte ne lit pas le bilan réparti', $$select public.bilan_annuel_complet(t.id('org_alice'), (select n from an))$$, '42501');
select t.refuse('ni les dépenses réparties', $$select * from public.depenses_reparties(t.id('org_alice'), '2026-01-01', '2026-12-31')$$, '42501');
select t.vaut('son propre bilan est vide', $$select jsonb_array_length(public.bilan_annuel_complet(t.id('org_bruno'), (select n from an)) -> 'lots')$$, '0');
