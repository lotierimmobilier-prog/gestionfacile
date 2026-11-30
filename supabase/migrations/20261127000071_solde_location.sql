-- =============================================================================
-- Un seul calcul du solde d'une location.
-- -----------------------------------------------------------------------------
-- La liste des locations affichait « 81 250 € à recevoir » (le loyer de décembre, pas encore échu, compris) quand la fiche et le
-- tableau de bord affichaient 80 000 €. Le solde est désormais calculé UNE fois, ici, à partir de l'état des échéances :
--   * en_retard_cents : ce qui est échu et non réglé (échéance dont la date est passée) ;
--   * a_venir_cents   : ce qui est appelé mais pas encore échu ;
--   * avance_cents    : ce que le locataire a versé ou repris en avance (trop-perçu), imputé sur les prochains loyers ;
--   * repris_cents    : les loyers antérieurs à la gestion (information : ils ne figurent dans aucun total) ;
--   * solde_cents     : le solde comptable, inchangé (appelé − reçu − avances reprises) ;
--   * credit_reprise_cents : la part de l'avance qui vient de la reprise (et non d'un paiement reçu).
-- Les loyers repris (migration 70) n'existent pas dans les échéances : ils ne peuvent donc figurer ni en retard ni à venir.
-- Les écrans (liste, fiche, tableau de bord, loyers, appel de loyer) lisent cette vue ou cette fonction, jamais leur propre somme.
-- Migration additive : les colonnes existantes de baux_soldes sont conservées, dans le même ordre.
-- Retour arrière : supabase/retour/20261127000071_solde_location.sql
-- =============================================================================

create or replace view public.baux_soldes with (security_invoker = true) as
  with sommes as (
    select b.id as bail_id, b.organisation_id,
           coalesce((select sum(total_cents) from public.echeances e where e.bail_id = b.id), 0)::bigint as appele_cents,
           coalesce((select sum(montant_cents) from public.paiements p where p.bail_id = b.id and p.annule_le is null and p.objet = 'loyer'), 0)::bigint as recu_cents,
           coalesce((select sum(-solde_cents) from public.reprises_historique rh where rh.bail_id = b.id and rh.annulee_le is null and rh.solde_cents < 0), 0)::bigint as credit_cents
      from public.baux b
  )
  select s.bail_id, s.organisation_id, s.appele_cents, s.recu_cents,
         (s.appele_cents - s.recu_cents - s.credit_cents)::bigint as solde_cents,
         coalesce(d.en_retard_cents, 0)::bigint as en_retard_cents,
         coalesce(d.a_venir_cents, 0)::bigint as a_venir_cents,
         greatest(0, s.recu_cents + s.credit_cents - s.appele_cents)::bigint as avance_cents,
         coalesce(rp.loyers_cents, 0)::bigint as repris_cents,
         rp.jusqu_au as repris_jusqu_au,
         s.credit_cents as credit_reprise_cents
    from sommes s
    left join lateral (
      select sum(e.reste_cents) filter (where e.en_retard) as en_retard_cents,
             sum(e.reste_cents) filter (where e.statut <> 'paye' and not e.en_retard) as a_venir_cents
        from public.echeances_etat e where e.bail_id = s.bail_id
    ) d on true
    left join public.reprises_historique rp on rp.bail_id = s.bail_id and rp.annulee_le is null;

-- Le solde d'une location, pour les écrans qui n'en lisent qu'une.
create function public.solde_location(p_bail uuid)
returns table (bail_id uuid, organisation_id uuid, appele_cents bigint, recu_cents bigint, solde_cents bigint, en_retard_cents bigint,
               a_venir_cents bigint, avance_cents bigint, repris_cents bigint, repris_jusqu_au date, credit_reprise_cents bigint)
language sql stable security invoker set search_path = '' as $$
  select s.bail_id, s.organisation_id, s.appele_cents, s.recu_cents, s.solde_cents, s.en_retard_cents, s.a_venir_cents, s.avance_cents,
         s.repris_cents, s.repris_jusqu_au, s.credit_reprise_cents
    from public.baux_soldes s where s.bail_id = p_bail
$$;
revoke execute on function public.solde_location(uuid) from public, anon;
grant execute on function public.solde_location(uuid) to authenticated, service_role;
