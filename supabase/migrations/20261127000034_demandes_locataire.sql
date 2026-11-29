-- =============================================================================
-- Demandes de réparation faites par le locataire, depuis son espace.
-- -----------------------------------------------------------------------------
-- Le locataire décrit un problème avec son lien personnel (le même que pour ses quittances) : cela crée une intervention « demande » dans les travaux du
-- bailleur, rattachée à son logement et à sa location. Le bailleur l'accepte (elle passe « à faire ») ou la refuse. Le locataire suit l'état de ses demandes.
-- Texte seulement (aucun fichier envoyé par un locataire). Mesures contre l'abus : 3 demandes par jour et 10 en attente au plus, par location ; titre et
-- description bornés et nettoyés. Un lien invalide ou révoqué reçoit toujours la même réponse. Code : GF180.
-- =============================================================================
alter table public.interventions drop constraint interventions_statut_check;
alter table public.interventions add constraint interventions_statut_check check (statut in ('demande', 'a_faire', 'en_cours', 'termine', 'annule'));
alter table public.interventions add column origine text not null default 'bailleur' check (origine in ('bailleur', 'locataire'));

create function public.deposer_demande_locataire(p_jeton text, p_titre text, p_description text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_bail uuid; b public.baux; v_titre text; v_desc text;
begin
  if length(coalesce(p_jeton, '')) < 48 then return jsonb_build_object('statut', 'refuse'); end if;
  select bail_id into v_bail from public.acces_locataires where jeton_empreinte = private.empreinte(p_jeton) and revoque_le is null;
  if v_bail is null then return jsonb_build_object('statut', 'refuse'); end if;
  select * into b from public.baux where id = v_bail;
  if b.id is null or b.statut <> 'actif' then return jsonb_build_object('statut', 'refuse'); end if;
  -- Le texte vient de l'extérieur : caractères de contrôle retirés, espaces ramenés à un seul.
  v_titre := btrim(regexp_replace(coalesce(p_titre, ''), '[\x00-\x1f\x7f]+|\s{2,}', ' ', 'g'));
  v_desc := nullif(btrim(regexp_replace(coalesce(p_description, ''), '[\x00-\x08\x0b-\x1f\x7f]+', ' ', 'g')), '');
  if length(v_titre) not between 3 and 120 then return jsonb_build_object('statut', 'invalide', 'message', 'Décrivez le problème en quelques mots (3 à 120 caractères).'); end if;
  if length(coalesce(v_desc, '')) > 1000 then return jsonb_build_object('statut', 'invalide', 'message', 'Le détail est limité à 1 000 caractères.'); end if;
  if (select count(*) from public.interventions where bail_id = v_bail and origine = 'locataire' and created_at > now() - interval '1 day') >= 3
     or (select count(*) from public.interventions where bail_id = v_bail and origine = 'locataire' and statut = 'demande') >= 10 then
    return jsonb_build_object('statut', 'trop', 'message', 'Vous avez déjà envoyé plusieurs demandes. Votre bailleur les traite : réessayez demain.');
  end if;
  insert into public.interventions (organisation_id, lot_id, bail_id, titre, description, nature, statut, origine)
  values (b.organisation_id, b.lot_id, b.id, v_titre, v_desc, 'reparation', 'demande', 'locataire');
  return jsonb_build_object('statut', 'recu');
end $$;

-- Les demandes d'un locataire, avec un état en mots simples (jamais le coût, le prestataire ni les notes du bailleur).
create function public.demandes_locataire(p_jeton text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_bail uuid;
begin
  if length(coalesce(p_jeton, '')) < 48 then return '[]'::jsonb; end if;
  select bail_id into v_bail from public.acces_locataires where jeton_empreinte = private.empreinte(p_jeton) and revoque_le is null;
  if v_bail is null then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('titre', x.titre, 'cree_le', x.created_at::date,
           'etat', case x.statut when 'demande' then 'envoyee' when 'a_faire' then 'acceptee' when 'en_cours' then 'en_cours' when 'termine' then 'terminee' else 'refusee' end) order by x.created_at desc)
      from (select titre, created_at, statut from public.interventions where bail_id = v_bail and origine = 'locataire' order by created_at desc limit 20) x), '[]'::jsonb);
end $$;

revoke execute on function public.deposer_demande_locataire(text, text, text), public.demandes_locataire(text) from public, anon, authenticated;
grant execute on function public.deposer_demande_locataire(text, text, text), public.demandes_locataire(text) to anon, authenticated, service_role;
