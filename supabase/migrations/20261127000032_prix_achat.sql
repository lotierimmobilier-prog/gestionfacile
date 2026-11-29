-- Prix d'achat d'un logement, pour calculer sa rentabilité (loyers de l'année rapportés à ce prix). Facultatif, jamais exigé.
-- Écriture : propriétaire, gestionnaire, assistant (comme le reste de la fiche du logement, par les règles du logement).
alter table public.lots
  add column prix_achat_cents bigint check (prix_achat_cents between 1 and 100000000000),
  add column date_achat       date;
