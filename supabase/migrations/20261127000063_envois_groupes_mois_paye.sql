-- =============================================================================
-- Corrections de la campagne de tests (lot A) : envoi groupé du 25.
-- -----------------------------------------------------------------------------
-- * Un mois déjà entièrement réglé n'est pas appelé : le bail n'est plus servi par le passage du 25 (l'appel n'aurait rien à réclamer).
-- * La quittance du mois qui s'achève est cherchée sur TOUT le mois, et non plus seulement sur l'échéance qui commence le 1er : une période
--   au prorata (première échéance qui débute le 29, dernière qui s'arrête le 15…) porte aussi sa quittance.
-- Même signature, mêmes droits. Aucune donnée n'est réécrite.
-- =============================================================================

create or replace function public.envois_groupes_a_faire(p_aujourdhui date default null) returns table (bail_id uuid, organisation_id uuid, echeance_courante uuid, echeance_suivante uuid)
language sql stable security definer set search_path = '' as $$
  with jour as (select coalesce(p_aujourdhui, (now() at time zone 'Europe/Paris')::date) as d)
  select b.id, b.organisation_id, c.id, n.id
    from public.baux b
    cross join jour j
    join public.reglages_envois s on s.organisation_id = b.organisation_id and s.groupe_25 and s.actif_depuis is not null and s.actif_depuis <= j.d
    join public.echeances n on n.bail_id = b.id and n.nature = 'loyer' and n.periode_debut = (date_trunc('month', j.d) + interval '1 month')::date
    -- Le mois appelé n'est pas déjà soldé (tolérance d'un euro, comme partout).
    join public.echeances_etat ne on ne.id = n.id and ne.statut <> 'paye'
    left join public.echeances c on c.bail_id = b.id and c.nature = 'loyer'
         and c.periode_debut >= date_trunc('month', j.d)::date and c.periode_debut < (date_trunc('month', j.d) + interval '1 month')::date
   where b.statut = 'actif' and not b.est_demo and extract(day from j.d) >= 25
     and private.offre_comprend(b.organisation_id, 'envois_automatiques')
     and exists (select 1 from public.bail_parties bp join public.locataires l on l.id = bp.locataire_id where bp.bail_id = b.id and nullif(btrim(l.email), '') is not null)
     and not exists (select 1 from public.envois_emails m where m.bail_id = b.id and m.nature = 'groupe' and m.statut = 'envoye' and (m.created_at at time zone 'Europe/Paris')::date >= date_trunc('month', j.d)::date)
     and (select count(*) from public.envois_emails m where m.bail_id = b.id and m.nature = 'groupe' and m.statut = 'echec' and (m.created_at at time zone 'Europe/Paris')::date >= date_trunc('month', j.d)::date) < 3
$$;
