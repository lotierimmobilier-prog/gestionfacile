-- Retour arrière de 20261127000071_solde_location.sql : jamais joué au démarrage, à lancer à la main (psql).
-- La vue baux_soldes retrouve sa définition de la migration 70 (mêmes cinq colonnes) ; la fonction solde_location disparaît.
drop function public.solde_location(uuid);

drop view public.baux_soldes;
create view public.baux_soldes with (security_invoker = true) as
  select b.id as bail_id, b.organisation_id,
         coalesce((select sum(total_cents) from public.echeances e where e.bail_id = b.id), 0)::bigint as appele_cents,
         coalesce((select sum(montant_cents) from public.paiements p where p.bail_id = b.id and p.annule_le is null and p.objet = 'loyer'), 0)::bigint as recu_cents,
         (coalesce((select sum(total_cents) from public.echeances e where e.bail_id = b.id), 0)
          - coalesce((select sum(montant_cents) from public.paiements p where p.bail_id = b.id and p.annule_le is null and p.objet = 'loyer'), 0)
          - coalesce((select sum(-solde_cents) from public.reprises_historique rh where rh.bail_id = b.id and rh.annulee_le is null and rh.solde_cents < 0), 0))::bigint as solde_cents
    from public.baux b;
revoke all on public.baux_soldes from anon, authenticated;
grant select on public.baux_soldes to authenticated;
grant all on public.baux_soldes to service_role;
