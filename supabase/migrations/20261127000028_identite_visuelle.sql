-- =============================================================================
-- Logo et couleur : ouverts aux offres payantes (Plus et Pro Agence).
-- -----------------------------------------------------------------------------
-- Jusqu'ici la personnalisation entière (couleur, logo, informations légales d'agence) était réservée à la Pro. Désormais :
--   * « identite_visuelle » (Plus et Pro) : la couleur et le logo ;
--   * « marque_personnalisee » (Pro) : tout le reste (raison sociale, carte professionnelle, garants, mentions).
-- La base vérifie l'offre à chaque écriture, selon ce qui change. Code : GF004.
-- =============================================================================
insert into public.fonctionnalites (code, libelle) values ('identite_visuelle', 'Logo et couleur de votre espace');
insert into public.plan_fonctionnalites (plan_code, fonctionnalite_code) values ('plus', 'identite_visuelle'), ('pro', 'identite_visuelle');

create or replace function private.verifier_marque() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_visuel text[] := array['couleur', 'logo_type', 'logo_base64', 'updated_at'];
  v_legal boolean;
begin
  -- Les informations d'agence (tout sauf couleur et logo) : ont-elles reçu une valeur, ou changé ?
  if tg_op = 'INSERT' then
    v_legal := exists (select 1 from jsonb_each((to_jsonb(new) - v_visuel) - 'organisation_id') e where e.value <> 'null'::jsonb);
  else
    v_legal := (to_jsonb(new) - v_visuel) is distinct from (to_jsonb(old) - v_visuel);
  end if;
  if v_legal then
    if not private.offre_comprend(new.organisation_id, 'marque_personnalisee') then
      raise exception 'Les informations légales de l''agence font partie de l''offre Pro Agence.' using errcode = 'GF004';
    end if;
  elsif not private.offre_comprend(new.organisation_id, 'identite_visuelle') and not private.offre_comprend(new.organisation_id, 'marque_personnalisee') then
    raise exception 'Le logo et la couleur font partie des offres Plus et Pro Agence.' using errcode = 'GF004';
  end if;
  return new;
end $$;
