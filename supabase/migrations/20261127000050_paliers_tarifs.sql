-- =============================================================================
-- Tarif par paliers de logements (offre Plus) : le prix dépend du nombre de logements, jusqu'à un prix « logements illimités ».
-- -----------------------------------------------------------------------------
-- Les prix ne sont jamais dans le code : chaque palier est une ligne (jusqu'à N logements, prix mensuel TTC en centimes). La dernière ligne, sans
-- limite de logements, est le prix « illimité ». Lecture publique (le tarif est affiché sur le site) ; écriture réservée à la plateforme (clé de service).
-- Les moins de N logements de l'offre gratuite restent gratuits (plans.lots_max). Code : GF310.
-- =============================================================================

create table public.paliers_tarifs (
  plan_code          text not null references public.plans (code) on delete cascade,
  ordre              integer not null,
  lots_max           integer check (lots_max > 0),                       -- NULL = logements illimités
  prix_mensuel_cents integer not null check (prix_mensuel_cents >= 0),
  primary key (plan_code, ordre)
);
-- Un seul palier sans limite par offre, et il vient en dernier.
create unique index paliers_tarifs_illimite on public.paliers_tarifs (plan_code) where lots_max is null;
alter table public.paliers_tarifs enable row level security;
revoke all on public.paliers_tarifs from anon, authenticated;
grant select on public.paliers_tarifs to anon, authenticated;
grant all on public.paliers_tarifs to service_role;
create policy paliers_tarifs_lecture on public.paliers_tarifs for select using (true);

-- Offre Plus, prix mensuels TTC (l'illimité est à 87 €).
insert into public.paliers_tarifs (plan_code, ordre, lots_max, prix_mensuel_cents) values
  ('plus', 1, 3, 690), ('plus', 2, 5, 990), ('plus', 3, 10, 1590), ('plus', 4, 15, 2190), ('plus', 5, 20, 2790), ('plus', 6, 30, 3890),
  ('plus', 7, 40, 4990), ('plus', 8, 50, 5990), ('plus', 9, 60, 6990), ('plus', 10, 70, 7390), ('plus', 11, 80, 7990), ('plus', 12, 90, 8490),
  ('plus', 13, null, 8700);
