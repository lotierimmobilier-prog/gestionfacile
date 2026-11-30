-- =============================================================================
-- Signature et tampon : ouverts à l'offre Plus (décision de Jérôme, 2026-11-30), comme le logo et la couleur.
-- -----------------------------------------------------------------------------
-- La migration 59 les réservait à la Pro Agence : pour private.verifier_marque, ces colonnes comptaient comme « informations d'agence ».
-- Elles rejoignent désormais « couleur et logo » (fonctionnalité identite_visuelle : Plus et Pro Agence). Le reste ne change pas :
-- les informations légales d'agence restent réservées à la Pro Agence. Code : GF004.
-- Migration additive : aucune donnée n'est touchée, seule la règle de contrôle à l'écriture change.
-- Retour arrière : supabase/retour/20261127000076_signature_tampon_plus.sql
-- =============================================================================
create or replace function private.verifier_marque() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_visuel text[] := array['couleur', 'logo_type', 'logo_base64', 'signature_type', 'signature_base64', 'tampon_type', 'tampon_base64', 'updated_at'];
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
    raise exception 'Le logo, la couleur, la signature et le tampon font partie des offres Plus et Pro Agence.' using errcode = 'GF004';
  end if;
  return new;
end $$;
