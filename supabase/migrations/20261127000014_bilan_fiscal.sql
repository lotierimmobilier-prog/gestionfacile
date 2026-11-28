-- =============================================================================
-- Lot 7 — bilan annuel et aide à la déclaration des revenus locatifs.
-- -----------------------------------------------------------------------------
-- Le bilan d'une année range, par logement, ce qui a été ENCAISSÉ dans l'année
-- (et non ce qui était dû) : c'est la règle des revenus fonciers. Chaque
-- paiement est rapproché des loyers qu'il solde, du plus ancien au plus récent,
-- pour séparer le loyer des charges. Les dépenses sont rangées par catégorie.
-- Les seuils et abattements vivent en table, datés par année de revenus :
-- une loi de finances qui les change ajoute une ligne, sans toucher au code.
-- À VALIDER PAR UN FISCALISTE : valeurs reprises de mémoire (CGI art. 32 et 50-0).
-- =============================================================================

create table public.parametres_fiscaux (
  code        text not null,
  a_partir_de integer not null,          -- première année de revenus concernée
  valeur      integer not null,          -- centimes, ou pourcentage selon le code
  reference   text not null,
  primary key (code, a_partir_de)
);
insert into public.parametres_fiscaux (code, a_partir_de, valeur, reference) values
  ('micro_foncier_plafond_cents',  2020, 1500000, 'CGI, art. 32 : recettes brutes annuelles de 15 000 € au plus'),
  ('micro_foncier_abattement_pct', 2020, 30,      'CGI, art. 32 : abattement forfaitaire de 30 %'),
  ('micro_bic_plafond_cents',      2023, 7770000, 'CGI, art. 50-0 : location meublée de longue durée, 77 700 €'),
  ('micro_bic_abattement_pct',     2023, 50,      'CGI, art. 50-0 : abattement forfaitaire de 50 %'),
  ('frais_gestion_forfait_cents',  2020, 2000,    'Déclaration 2044, ligne 222 : 20 € par local');
alter table public.parametres_fiscaux enable row level security;
revoke all on public.parametres_fiscaux from anon, authenticated;
grant select on public.parametres_fiscaux to authenticated;
grant all on public.parametres_fiscaux to service_role;
create policy parametres_fiscaux_lecture on public.parametres_fiscaux for select to authenticated using (true);

create function public.bilan_annuel(p_org uuid, p_annee integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_debut date := make_date(p_annee, 1, 1); v_fin date := make_date(p_annee, 12, 31); v jsonb;
begin
  if not private.peut_lire(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  with p as (
    select pa.id, pa.bail_id, pa.date_paiement, pa.montant_cents::bigint as montant,
           sum(pa.montant_cents::bigint) over (partition by pa.bail_id order by pa.date_paiement, pa.created_at, pa.id) as fin
      from public.paiements pa join public.baux b on b.id = pa.bail_id
     where pa.organisation_id = p_org and pa.annule_le is null and pa.objet = 'loyer' and not b.est_demo
  ), e as (
    select ec.bail_id, ec.loyer_cents, ec.total_cents::bigint as total, ec.nature,
           sum(ec.total_cents::bigint) over (partition by ec.bail_id order by ec.periode_debut, ec.id) as fin
      from public.echeances ec where ec.organisation_id = p_org and ec.total_cents > 0
  ), part as (
    -- Part de chaque paiement de l'année qui solde chaque loyer.
    select p.id, p.bail_id, e.nature, e.loyer_cents, e.total,
           least(p.fin, e.fin) - greatest(p.fin - p.montant, e.fin - e.total) as couvert
      from p join e on e.bail_id = p.bail_id and least(p.fin, e.fin) > greatest(p.fin - p.montant, e.fin - e.total)
     where p.date_paiement between v_debut and v_fin
  ), par_bail as (
    select bail_id,
           sum(round(couvert * loyer_cents::numeric / total)) filter (where nature <> 'remboursement') as loyers,
           sum(couvert) filter (where nature <> 'remboursement') as affecte,
           sum(couvert) as rapproche
      from part group by bail_id
  ), recu as (
    select bail_id, sum(montant) as total from p where date_paiement between v_debut and v_fin group by bail_id
  ), par_lot as (
    -- Un paiement qui dépasse les loyers appelés est un loyer payé d'avance.
    select b.lot_id,
           sum(coalesce(pb.loyers, 0) + (r.total - coalesce(pb.rapproche, 0)))::bigint as loyers,
           sum(coalesce(pb.affecte, 0) - coalesce(pb.loyers, 0))::bigint as charges
      from recu r join public.baux b on b.id = r.bail_id left join par_bail pb on pb.bail_id = r.bail_id
     group by b.lot_id
  ), dep as (
    select lot_id, jsonb_object_agg(categorie, total) as detail
      from (select d.lot_id, d.categorie::text, sum(d.montant_cents)::bigint as total from public.depenses d
             where d.organisation_id = p_org and d.annulee_le is null and d.date_paiement between v_debut and v_fin
             group by d.lot_id, d.categorie) x group by lot_id
  )
  select jsonb_build_object('annee', p_annee,
    'lots', coalesce((select jsonb_agg(jsonb_build_object(
        'lot_id', l.id, 'designation', l.designation,
        'meuble', coalesce((select bool_or(b.type in ('meuble', 'mobilite', 'etudiant')) from public.baux b
                             where b.lot_id = l.id and b.date_debut <= v_fin and coalesce(b.date_fin, v_fin) >= v_debut), l.meuble),
        'loyers_cents', coalesce(pl.loyers, 0), 'charges_cents', coalesce(pl.charges, 0),
        'depenses', coalesce(dep.detail, '{}'::jsonb)) order by l.designation)
      from public.lots l left join par_lot pl on pl.lot_id = l.id left join dep on dep.lot_id = l.id
     where l.organisation_id = p_org and not l.est_demo and (pl.lot_id is not null or dep.lot_id is not null)), '[]'::jsonb),
    'depenses_sans_logement', coalesce((select detail from dep where lot_id is null), '{}'::jsonb))
  into v;
  return v;
end $$;

-- Export comptable : les lignes des écritures validées d'une année (offres Plus et Pro).
create function public.export_ecritures(p_org uuid, p_annee integer)
returns table (numero bigint, date_ecriture date, journal text, compte text, compte_libelle text, libelle text, piece text, debit_cents integer, credit_cents integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.peut_lire(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  perform private.exiger_fonctionnalite(p_org, 'export_comptable');
  return query
    select e.numero, e.date_ecriture, j.code, c.numero, c.libelle, coalesce(l.libelle, e.libelle), e.piece, l.debit_cents, l.credit_cents
      from public.ecritures e join public.journaux j on j.id = e.journal_id
      join public.ecriture_lignes l on l.ecriture_id = e.id join public.comptes c on c.id = l.compte_id
     where e.organisation_id = p_org and e.statut = 'validee' and extract(year from e.date_ecriture) = p_annee
     order by e.numero, l.debit_cents desc, c.numero;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function public.espace_locataire(text) to anon;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;
