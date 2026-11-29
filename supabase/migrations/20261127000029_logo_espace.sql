-- =============================================================================
-- Le logo du bailleur sur la quittance que le locataire télécharge avec son lien.
-- -----------------------------------------------------------------------------
-- Le logo est lourd (jusqu'à 200 Ko) : il n'est pas dans l'ensemble que renvoie « espace_locataire » (lu à chaque ouverture de page),
-- mais dans cette fonction à part, appelée seulement au moment de fabriquer le PDF. Même contrôle d'accès que l'espace : le lien
-- doit être valable et non révoqué. Rien d'autre que le logo n'est rendu.
-- =============================================================================
create function public.espace_logo(p_jeton text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_bail uuid; m public.organisation_marque;
begin
  if length(coalesce(p_jeton, '')) < 48 then return null; end if;
  select bail_id into v_bail from public.acces_locataires where jeton_empreinte = private.empreinte(p_jeton) and revoque_le is null;
  if v_bail is null then return null; end if;
  select mq.* into m from public.baux b join public.organisation_marque mq on mq.organisation_id = b.organisation_id where b.id = v_bail;
  if m.organisation_id is null or m.logo_base64 is null then return null; end if;
  return jsonb_build_object('logo_type', m.logo_type, 'logo_base64', m.logo_base64);
end $$;
revoke execute on function public.espace_logo(text) from public, anon, authenticated;
grant execute on function public.espace_logo(text) to anon, authenticated, service_role;
