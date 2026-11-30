-- Retour arrière de 20261127000076 : la signature et le tampon redeviennent réservés à la Pro Agence (contrôle de la migration 28).
-- Les images déjà posées par des comptes Plus restent en base ; elles ne pourront plus être modifiées hors Pro Agence.
-- À jouer à la main, jamais au démarrage. Sans begin/commit : l'appelant choisit la transaction.
create or replace function private.verifier_marque() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_visuel text[] := array['couleur', 'logo_type', 'logo_base64', 'updated_at'];
  v_legal boolean;
begin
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
