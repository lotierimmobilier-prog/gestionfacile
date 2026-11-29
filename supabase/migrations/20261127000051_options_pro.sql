-- =============================================================================
-- Offre Pro Agence : prix de base selon le nombre de logements (mêmes paliers que Plus au départ) + SUPPLÉMENTS MENSUELS par option.
-- -----------------------------------------------------------------------------
-- Chaque option de l'offre Pro (mandats, comptes rendus, espace propriétaire, banque, garantie des loyers impayés, marque, équipe) a un supplément mensuel
-- TTC en centimes, réglé dans l'administration de la plateforme. 0 = incluse. Une option désactivée n'est plus proposée sur le site. Lecture publique ;
-- écriture par l'administrateur de la plateforme seulement. Les prix ne sont jamais dans le code. Code : GF320.
-- =============================================================================

create table public.options_pro (
  code                     text primary key,
  ordre                    integer not null,
  libelle                  text not null,
  detail                   text not null,
  supplement_mensuel_cents integer not null default 0 check (supplement_mensuel_cents between 0 and 100000),
  actif                    boolean not null default true
);
alter table public.options_pro enable row level security;
revoke all on public.options_pro from anon, authenticated;
grant select on public.options_pro to anon, authenticated;
grant all on public.options_pro to service_role;
create policy options_pro_lecture on public.options_pro for select using (true);

insert into public.options_pro (code, ordre, libelle, detail) values
  ('mandats',   1, 'Mandats et honoraires',            'Un mandat par propriétaire, numéroté, avec honoraires et TVA ; le propriétaire du logement figure comme bailleur sur ses quittances.'),
  ('crg',       2, 'Comptes rendus de gestion',        'Loyers encaissés, honoraires, dépenses, garantie des loyers impayés et reversement, validés puis figés, en PDF.'),
  ('extranet',  3, 'Espace en ligne du propriétaire',  'Un lien personnel, à votre nom, pour que chaque propriétaire consulte ses comptes rendus.'),
  ('banque',    4, 'Banque',                           'Ordres de virement et prélèvements SEPA, import de relevés, rapprochement avec les loyers.'),
  ('gli',       5, 'Garantie des loyers impayés',      'Contrats, adhésions par bail, cotisation mensuelle calculée, bordereau PDF pour l''assureur.'),
  ('marque',    6, 'Votre marque et vos mentions légales', 'Logo, couleur et mentions légales (société, carte professionnelle, garant, assurance, médiateur) sur tous les documents.'),
  ('equipe',    7, 'Équipe et rôles',                  'Gestionnaire, comptable, assistant, lecteur : chacun ne fait que ce que son rôle permet.');

-- Même grille de logements que l'offre Plus au départ ; l'administrateur peut la faire diverger plus tard.
insert into public.paliers_tarifs (plan_code, ordre, lots_max, prix_mensuel_cents)
select 'pro', ordre, lots_max, prix_mensuel_cents from public.paliers_tarifs where plan_code = 'plus';

create function public.admin_regler_option_pro(p_code text, p_supplement_cents integer, p_actif boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.est_admin_plateforme() then raise exception 'Action réservée à l''administration de la plateforme.' using errcode = '42501'; end if;
  if p_supplement_cents is null or p_supplement_cents < 0 or p_supplement_cents > 100000 then
    raise exception 'Le supplément se situe entre 0 et 1 000 € par mois.' using errcode = 'GF320';
  end if;
  update public.options_pro set supplement_mensuel_cents = p_supplement_cents, actif = coalesce(p_actif, true) where code = p_code;
  if not found then raise exception 'Option inconnue.' using errcode = 'GF320'; end if;
end $$;
revoke execute on function public.admin_regler_option_pro(text, integer, boolean) from public, anon;
grant execute on function public.admin_regler_option_pro(text, integer, boolean) to authenticated, service_role;
