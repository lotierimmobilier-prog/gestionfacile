-- =============================================================================
-- Dépense affectée à « Tous » : répartie à la lecture entre les logements actifs. Code : GF230 (aucune erreur levée ici : lecture seule).
-- -----------------------------------------------------------------------------
-- Une dépense saisie sans logement (le choix « Tous » du formulaire) sortait de tous les calculs. Elle est désormais RÉPARTIE À LA LECTURE :
-- aucune donnée n'est réécrite, la ligne de la table `depenses` reste telle que saisie (lot_id nul), seul le calcul la partage.
--
-- Logements concernés par une dépense : ceux du compte qui ne sont pas des exemples, au statut « vacant » ou « loué » (ni vendus, ni sortis de gestion), et
-- déjà achetés à la date de la dépense (date d'achat inconnue = concerné).
-- Clé de répartition, choisie dépense par dépense parmi ces logements :
--   1. au prorata du prix d'achat, si TOUS les logements concernés en ont un ;
--   2. sinon au prorata de la surface, si TOUS en ont une ;
--   3. sinon à parts égales.
-- Calcul en centimes entiers : chaque part est arrondie vers le bas, le reste d'arrondi va au premier logement (ordre de la désignation, puis de l'identifiant),
-- de sorte que la somme des parts est EXACTEMENT le montant de la dépense. Sans logement concerné, la dépense reste « sans logement précisé ».
--
-- Trois fonctions, aucune table ni colonne nouvelle :
--   private.depenses_tous_reparties    les parts des dépenses « Tous » (base commune des deux fonctions publiques) ;
--   public.depenses_reparties          toutes les dépenses du compte sur une période, chacune rattachée à un logement (écran Rentabilité) ;
--   public.bilan_annuel_complet        le bilan annuel de `bilan_annuel`, auquel s'ajoutent les parts des dépenses « Tous » (Rapports, PDF, 2044).
-- `bilan_annuel` reste inchangée.
-- =============================================================================

create function private.depenses_tous_reparties(p_org uuid, p_debut date, p_fin date)
returns table (depense_id uuid, lot_id uuid, date_paiement date, categorie text, montant_cents bigint)
language sql stable security definer set search_path = '' as $$
  with d as (
    select x.id, x.date_paiement, x.categorie::text as categorie, x.montant_cents
      from public.depenses x
     where x.organisation_id = p_org and x.lot_id is null and x.annulee_le is null and x.date_paiement between p_debut and p_fin
  ), cand as (
    select d.id as dep, l.id as lot, l.designation, l.prix_achat_cents, l.surface_m2
      from d join public.lots l
        on l.organisation_id = p_org and not l.est_demo and l.statut in ('vacant', 'loue')
       and (l.date_achat is null or l.date_achat <= d.date_paiement)
  ), cles as (
    select dep, case when bool_and(prix_achat_cents is not null) then 'prix' when bool_and(surface_m2 is not null) then 'surface' else 'egal' end as cle
      from cand group by dep
  ), poids as (
    select c.dep, c.lot,
           case m.cle when 'prix' then c.prix_achat_cents::numeric when 'surface' then c.surface_m2 * 100 else 1::numeric end as w,
           row_number() over (partition by c.dep order by c.designation, c.lot) as rang
      from cand c join cles m on m.dep = c.dep
  ), part as (
    select p.dep, p.lot, p.rang,
           floor(d.montant_cents * p.w / sum(p.w) over (partition by p.dep))::bigint as m
      from poids p join d on d.id = p.dep
  )
  select d.id, p.lot, d.date_paiement, d.categorie,
         p.m + case when p.rang = 1 then d.montant_cents - sum(p.m) over (partition by p.dep) else 0 end
    from part p join d on d.id = p.dep
   order by d.date_paiement, d.id, p.rang
$$;

-- Toutes les dépenses non annulées d'une période, chacune rattachée à un logement. Une dépense « Tous » qu'aucun logement ne peut recevoir garde lot_id nul.
create function public.depenses_reparties(p_org uuid, p_debut date, p_fin date)
returns table (lot_id uuid, date_paiement date, categorie text, montant_cents bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.peut_lire(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  return query
    select x.lot_id, x.date_paiement, x.categorie::text, x.montant_cents::bigint
      from public.depenses x
     where x.organisation_id = p_org and x.annulee_le is null and x.date_paiement between p_debut and p_fin
       and (x.lot_id is not null or not exists (select 1 from private.depenses_tous_reparties(p_org, p_debut, p_fin) r where r.depense_id = x.id))
    union all
    select r.lot_id, r.date_paiement, r.categorie, r.montant_cents from private.depenses_tous_reparties(p_org, p_debut, p_fin) r;
end $$;

-- Somme de deux objets { catégorie: centimes }.
create function private.additionner_depenses(a jsonb, b jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, coalesce((a ->> k)::bigint, 0) + coalesce((b ->> k)::bigint, 0)), '{}'::jsonb)
    from (select jsonb_object_keys(a) as k union select jsonb_object_keys(b)) cles
$$;

create function public.bilan_annuel_complet(p_org uuid, p_annee integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_debut date := make_date(p_annee, 1, 1); v_fin date := make_date(p_annee, 12, 31); v jsonb; v_lots jsonb; v_reste jsonb;
begin
  if not private.peut_lire(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  v := public.bilan_annuel(p_org, p_annee);
  with rep as (
    select r.depense_id, r.lot_id, r.categorie, r.montant_cents from private.depenses_tous_reparties(p_org, v_debut, v_fin) r
  ), par_lot as (
    select lot_id, jsonb_object_agg(categorie, total) as detail, sum(total)::bigint as somme
      from (select lot_id, categorie, sum(montant_cents)::bigint as total from rep group by lot_id, categorie) x group by lot_id
  ), existants as (
    select (e ->> 'lot_id')::uuid as lot_id, e as lot from jsonb_array_elements(coalesce(v -> 'lots', '[]'::jsonb)) e
  ), tous as (
    select coalesce(ex.lot_id, pl.lot_id) as lot_id,
           case when ex.lot_id is not null then
             ex.lot || jsonb_build_object('depenses', private.additionner_depenses(ex.lot -> 'depenses', coalesce(pl.detail, '{}'::jsonb)),
                                          'reparties_cents', coalesce(pl.somme, 0))
           else
             jsonb_build_object('lot_id', l.id, 'designation', l.designation,
               'meuble', coalesce((select bool_or(b.type in ('meuble', 'mobilite', 'etudiant')) from public.baux b
                                    where b.lot_id = l.id and b.date_debut <= v_fin and coalesce(b.date_fin, v_fin) >= v_debut), l.meuble),
               'loyers_cents', 0, 'charges_cents', 0, 'depenses', pl.detail, 'reparties_cents', pl.somme)
           end as lot,
           coalesce(ex.lot ->> 'designation', l.designation) as designation
      from existants ex full join par_lot pl on pl.lot_id = ex.lot_id
      left join public.lots l on l.id = pl.lot_id
  )
  select coalesce(jsonb_agg(lot order by designation, lot_id), '[]'::jsonb) into v_lots from tous;
  select coalesce(jsonb_object_agg(categorie, total), '{}'::jsonb) into v_reste
    from (select d.categorie::text as categorie, sum(d.montant_cents)::bigint as total from public.depenses d
           where d.organisation_id = p_org and d.lot_id is null and d.annulee_le is null and d.date_paiement between v_debut and v_fin
             and not exists (select 1 from private.depenses_tous_reparties(p_org, v_debut, v_fin) r where r.depense_id = d.id)
           group by d.categorie) x;
  return jsonb_set(jsonb_set(v, '{lots}', v_lots), '{depenses_sans_logement}', v_reste);
end $$;

revoke execute on function public.depenses_reparties(uuid, date, date), public.bilan_annuel_complet(uuid, integer) from public, anon;
grant execute on function public.depenses_reparties(uuid, date, date), public.bilan_annuel_complet(uuid, integer) to authenticated, service_role;
revoke execute on function private.depenses_tous_reparties(uuid, date, date), private.additionner_depenses(jsonb, jsonb) from public, anon, authenticated;
