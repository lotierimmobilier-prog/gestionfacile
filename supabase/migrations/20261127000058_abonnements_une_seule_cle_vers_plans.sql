-- Correctif : la migration 55 avait ajouté une deuxième clé étrangère abonnements → plans (offre_souhaitee). PostgREST ne sait alors plus quelle jointure suivre
-- pour « plans(*) » : la lecture de l'abonnement échouait, et la page de connexion et l'espace se renvoyaient l'un à l'autre en boucle.
-- Une table ne doit avoir qu'une seule clé vers plans : l'offre souhaitée est contrôlée par une règle de valeurs, et par demander_offre.
alter table public.abonnements drop constraint if exists abonnements_offre_souhaitee_fkey;
alter table public.abonnements drop constraint if exists abonnements_offre_souhaitee_connue;
alter table public.abonnements add constraint abonnements_offre_souhaitee_connue check (offre_souhaitee is null or offre_souhaitee in ('plus', 'pro'));
