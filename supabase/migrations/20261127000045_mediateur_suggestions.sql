-- =============================================================================
-- Adresse du médiateur et de l'assureur de responsabilité civile professionnelle (mentions légales de l'agence), et mémoire des saisies.
-- -----------------------------------------------------------------------------
-- Une mention légale donne le NOM et l'ADRESSE du médiateur de la consommation, de l'assureur et du garant (le garant avait déjà la sienne).
-- Les noms et adresses déjà saisis par une personne sont gardés POUR ELLE SEULE (ses suggestions), pour pré-remplir la saisie d'un compte à l'autre :
-- jamais partagés avec d'autres utilisateurs. Code : GF260.
-- =============================================================================

alter table public.organisation_marque add column mediateur_adresse text, add column assureur_rcp_adresse text;

create table public.suggestions_saisie (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  genre      text not null check (genre in ('mediateur', 'garant', 'assureur')),
  nom        text not null check (length(btrim(nom)) between 1 and 160),
  adresse    text not null check (length(btrim(adresse)) between 1 and 300),
  updated_at timestamptz not null default now(),
  primary key (user_id, genre, nom)
);
alter table public.suggestions_saisie enable row level security;
revoke all on public.suggestions_saisie from anon, authenticated;
grant select, insert, update, delete on public.suggestions_saisie to authenticated;
grant all on public.suggestions_saisie to service_role;
create policy suggestions_saisie_siennes on public.suggestions_saisie for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
