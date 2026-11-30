-- Régularisation des charges : prorata sur la période d'occupation du locataire (données fictives).
-- Les dates se calculent sur l'année civile précédente, pour que le test reste vrai quelle que soit la date du jour.
create function t.an() returns integer language sql stable as $$ select extract(year from current_date)::integer - 1 $$;
grant execute on function t.an() to authenticated;

select t.connecter(t.id('alice'));
insert into t.ids select 'org_alice', public.creer_organisation('Alice Test', 'particulier');
select t.connecter(t.id('bruno'));
insert into t.ids select 'org_bruno', public.creer_organisation('Bruno Test', 'particulier');
select t.role('service_role');
update public.abonnements set plan_code = 'plus' where organisation_id = t.id('org_alice');
select t.connecter(t.id('alice'));
with l as (insert into public.lots (organisation_id, designation) values (t.id('org_alice'), 'Garage fictif'), (t.id('org_alice'), 'Cave fictive'), (t.id('org_alice'), 'Box fictif') returning id, designation)
insert into t.ids select 'lot_' || lower(left(designation, 1)), id from l;

-- Les mois d'une période : 12 mois civils entiers, 4 mois entiers, un demi-mois.
select t.role('postgres');
select t.vaut('une année civile pèse 12 mois', $$select private.mois_de_periode(make_date(t.an(), 1, 1), make_date(t.an(), 12, 31))::integer$$, '12');
select t.vaut('septembre à décembre pèse 4 mois', $$select private.mois_de_periode(make_date(t.an(), 9, 1), make_date(t.an(), 12, 31))::integer$$, '4');
select t.vaut('du 16 au 30 septembre : la moitié d''un mois', $$select round(private.mois_de_periode(make_date(t.an(), 9, 16), make_date(t.an(), 9, 30)), 4)$$, '0.5000');

select t.connecter(t.id('alice'));

-- Scénario : bail garage commencé le 1er septembre, provision de 20 €/mois, TEOM de 120 €, régularisation de l'année civile.
insert into t.ids select 'bail_g', public.creer_location(t.id('org_alice'), t.id('lot_g'), '{"nom":"Petit"}',
  jsonb_build_object('type', 'garage', 'date_debut', make_date(t.an(), 9, 1), 'loyer_cents', 8000, 'charges_cents', 2000));
select public.enregistrer_depense(t.id('org_alice'), t.id('lot_g'), make_date(t.an(), 6, 15), 'TEOM', null, 12000, 'teom');
select t.vaut('120 € de TEOM au prorata de 4/12 = 40 € ; 4 provisions de 20 € = 80 € ; solde -40 €',
  $$select (s ->> 'charges_totales_cents') || '/' || (s ->> 'charges_reelles_cents') || '/' || (s ->> 'provisions_cents') || '/' || (s ->> 'solde_cents')
      from public.simuler_regularisation(t.id('bail_g'), make_date(t.an(), 1, 1), make_date(t.an(), 12, 31)) s$$, '12000/4000/8000/-4000');
select t.vaut('le détail du prorata est rendu',
  $$select ((s ->> 'occupation_debut')::date = make_date(t.an(), 9, 1)) || '/' || ((s ->> 'occupation_fin')::date = make_date(t.an(), 12, 31)) || '/' || (s ->> 'mois_occupes')::numeric || '/' || (s ->> 'mois_periode')::numeric
      from public.simuler_regularisation(t.id('bail_g'), make_date(t.an(), 1, 1), make_date(t.an(), 12, 31)) s$$, 'true/true/4.0000/12.0000');
insert into t.ids select 'reg_g', public.appliquer_regularisation(t.id('bail_g'), make_date(t.an(), 1, 1), make_date(t.an(), 12, 31));
select t.vaut('le détail est conservé avec la régularisation',
  $$select charges_totales_cents || '/' || charges_reelles_cents || '/' || solde_cents || '/' || (occupation_debut = make_date(t.an(), 9, 1)) || '/' || mois_occupes || '/' || mois_periode from public.regularisations where id = t.id('reg_g')$$,
  '12000/4000/-4000/true/4.0000/12.0000');
select t.vaut('le trop-perçu de 40 € est crédité au locataire',
  $$select sum(montant_cents) from public.paiements where bail_id = t.id('bail_g') and origine = 'regularisation' and annule_le is null$$, '4000');

-- Une période qui précède l'entrée du locataire : rien à régulariser.
select t.refuse('période antérieure au bail', $$select public.simuler_regularisation(t.id('bail_g'), make_date(t.an() - 1, 1, 1), make_date(t.an() - 1, 12, 31))$$, 'GF031');

-- Un mois entamé : entrée le 11 septembre, 3,6667 mois sur 12.
insert into t.ids select 'bail_c', public.creer_location(t.id('org_alice'), t.id('lot_c'), '{"nom":"Martin"}',
  jsonb_build_object('type', 'garage', 'date_debut', make_date(t.an(), 9, 11), 'loyer_cents', 8000, 'charges_cents', 0));
select public.enregistrer_depense(t.id('org_alice'), t.id('lot_c'), make_date(t.an(), 3, 10), 'Eau froide commune', null, 24000, 'consommations_communes');
select t.vaut('entrée le 11/09 : 24 000 × 3,6667 / 12 = 7 333',
  $$select (s ->> 'charges_reelles_cents') || '/' || (s ->> 'mois_occupes') from public.simuler_regularisation(t.id('bail_c'), make_date(t.an(), 1, 1), make_date(t.an(), 12, 31)) s$$, '7333/3.6667');

-- Un locataire présent toute la période supporte la totalité des charges, comme avant.
insert into t.ids select 'bail_b', public.creer_location(t.id('org_alice'), t.id('lot_b'), '{"nom":"Leroy"}',
  jsonb_build_object('type', 'garage', 'date_debut', make_date(t.an() - 1, 6, 1), 'loyer_cents', 8000, 'charges_cents', 0));
select public.enregistrer_depense(t.id('org_alice'), t.id('lot_b'), make_date(t.an(), 2, 1), 'Entretien', null, 9999, 'entretien_recuperable');
select t.vaut('bail couvrant toute la période : aucune réduction',
  $$select (s ->> 'charges_totales_cents') || '/' || (s ->> 'charges_reelles_cents') from public.simuler_regularisation(t.id('bail_b'), make_date(t.an(), 1, 1), make_date(t.an(), 12, 31)) s$$, '9999/9999');
select t.vaut('la balance comptable reste équilibrée', $$select sum(solde_cents) from public.soldes_comptes$$, '0');

-- Cloisonnement
select t.connecter(t.id('bruno'));
select t.refuse('un autre compte ne simule pas', $$select public.simuler_regularisation(t.id('bail_g'), make_date(t.an(), 1, 1), make_date(t.an(), 12, 31))$$, '42501');
