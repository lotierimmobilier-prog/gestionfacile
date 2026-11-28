-- Lot 7 — bilan annuel : ce qui est encaissé dans l'année, loyer et charges séparés.
select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'A'), (t.id('org_alice'), 'B') returning id, designation)
insert into t.ids select 'lot_' || lower(designation), id from l;
create temp table an on commit drop as select extract(year from current_date)::int as n;
grant select on an to public;

-- A : location vide, 600 € + 50 € de charges, depuis le 1er janvier de l'an dernier.
insert into t.ids select 'bail_a', public.creer_location(t.id('org_alice'), t.id('lot_a'), '{"nom":"Durand"}',
  jsonb_build_object('type', 'vide', 'date_debut', make_date((select n from an) - 1, 1, 1), 'loyer_cents', 60000, 'charges_cents', 5000));
select public.enregistrer_paiement(t.id('bail_a'), 65000, make_date((select n from an) - 1, 1, 5), 'virement', 'locataire', null);
select public.enregistrer_paiement(t.id('bail_a'), 32500, make_date((select n from an) - 1, 2, 10), 'virement', 'locataire', null);
select public.enregistrer_paiement(t.id('bail_a'), 100000, make_date((select n from an), 1, 1), 'virement', 'locataire', null);
select public.enregistrer_depense(t.id('org_alice'), t.id('lot_a'), make_date((select n from an) - 1, 3, 1), 'Peinture', null, 20000, 'travaux');
select public.enregistrer_depense(t.id('org_alice'), t.id('lot_a'), make_date((select n from an) - 1, 10, 15), 'Taxe foncière', null, 80000, 'taxe_fonciere');
select public.enregistrer_depense(t.id('org_alice'), null, make_date((select n from an) - 1, 6, 1), 'Assurance', null, 12000, 'assurance');

create temp table b1 on commit drop as select public.bilan_annuel(t.id('org_alice'), (select n from an) - 1) as k;
create temp table b2 on commit drop as select public.bilan_annuel(t.id('org_alice'), (select n from an)) as k;
grant select on b1, b2 to public;
select t.vaut('un seul logement a bougé l''an dernier', $$select jsonb_array_length(k -> 'lots') from b1$$, '1');
select t.vaut('un mois entier puis un demi-mois : 900 € de loyers', $$select k -> 'lots' -> 0 ->> 'loyers_cents' from b1$$, '90000');
select t.vaut('et 75 € de charges', $$select k -> 'lots' -> 0 ->> 'charges_cents' from b1$$, '7500');
select t.vaut('la location vide n''est pas meublée', $$select k -> 'lots' -> 0 ->> 'meuble' from b1$$, 'false');
select t.vaut('les dépenses sont rangées par catégorie', $$select (k -> 'lots' -> 0 -> 'depenses' ->> 'travaux') || '/' || (k -> 'lots' -> 0 -> 'depenses' ->> 'taxe_fonciere') from b1$$, '20000/80000');
select t.vaut('une dépense sans logement reste à part', $$select k -> 'depenses_sans_logement' ->> 'assurance' from b1$$, '12000');
-- 1 000 € reçus cette année : fin de février (325), mars (650), 25 € sur avril.
select t.vaut('un paiement de janvier compte cette année, même s''il solde l''an dernier', $$select k -> 'lots' -> 0 ->> 'loyers_cents' from b2$$, '92308');
select t.vaut('loyers et charges font bien le total reçu', $$select (k -> 'lots' -> 0 ->> 'loyers_cents')::int + (k -> 'lots' -> 0 ->> 'charges_cents')::int from b2$$, '100000');
select t.vaut('aucune dépense cette année', $$select k -> 'lots' -> 0 ->> 'depenses' from b2$$, '{}');

-- B : meublé ; un paiement annulé ne compte pas, le dépôt de garantie non plus.
insert into t.ids select 'bail_b', public.creer_location(t.id('org_alice'), t.id('lot_b'), '{"nom":"Petit"}',
  jsonb_build_object('type', 'meuble', 'date_debut', make_date((select n from an), 1, 1), 'loyer_cents', 50000, 'depot_garantie_cents', 50000));
insert into t.ids select 'pb', public.enregistrer_paiement(t.id('bail_b'), 50000, make_date((select n from an), 1, 1), 'virement', 'locataire', null);
select public.annuler_paiement(t.id('pb'), 'chèque impayé');
select public.enregistrer_paiement(t.id('bail_b'), 20000, make_date((select n from an), 1, 1), 'virement', 'locataire', null);
select public.enregistrer_depot_garantie(t.id('bail_b'), 50000, make_date((select n from an), 1, 1), 'virement');
select t.vaut('meublé : seuls les 200 € de loyer encaissés comptent', $$select (x ->> 'meuble') || '/' || (x ->> 'loyers_cents') from jsonb_array_elements(public.bilan_annuel(t.id('org_alice'), (select n from an)) -> 'lots') x where x ->> 'designation' = 'B'$$, 'true/20000');

select t.vaut('les seuils fiscaux sont lisibles', $$select valeur from public.parametres_fiscaux where code = 'micro_foncier_plafond_cents'$$, '1500000');
select t.refuse('mais pas modifiables', $$update public.parametres_fiscaux set valeur = 1$$);
select t.refuse('l''export comptable fait partie des offres payantes', $$select * from public.export_ecritures(t.id('org_alice'), (select n from an))$$, 'GF004');
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
select t.connecter(t.id('alice'));
select t.vaut('l''export est équilibré : débits = crédits', $$select sum(debit_cents) = sum(credit_cents) and count(*) > 4 from public.export_ecritures(t.id('org_alice'), (select n from an))$$, 'true');

select t.connecter(t.id('bruno'));
select t.refuse('un autre compte ne lit pas le bilan d''Alice', $$select public.bilan_annuel(t.id('org_alice'), (select n from an))$$, '42501');
select t.refuse('ni son export', $$select * from public.export_ecritures(t.id('org_alice'), (select n from an))$$, '42501');
select t.vaut('son propre bilan est vide', $$select jsonb_array_length(public.bilan_annuel(t.id('org_bruno'), (select n from an)) -> 'lots')$$, '0');
