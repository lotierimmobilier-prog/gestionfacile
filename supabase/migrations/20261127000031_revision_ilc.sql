-- =============================================================================
-- Révision du loyer des baux commerciaux : l'indice des loyers commerciaux (ILC).
-- -----------------------------------------------------------------------------
-- Les baux d'habitation se révisent par l'IRL, les baux commerciaux par l'ILC. Même calcul (loyer × indice nouveau ÷ indice ancien),
-- même trimestre de référence, même date anniversaire. Le gel des loyers des logements classés F et G ne concerne pas un local commercial.
-- AUCUNE valeur d'ILC n'est préremplie : chaque indice publié par l'Insee est saisi par l'administration de la plateforme (admin_enregistrer_indice),
-- comme l'IRL. Tant qu'il manque, la révision l'annonce et ne calcule rien. Les baux professionnels (ILAT) restent à venir. Code : GF030.
-- =============================================================================
alter table public.revisions add column indice_code text not null default 'IRL' check (indice_code in ('IRL', 'ILC'));

create or replace function public.simuler_revision(p_bail uuid, p_trimestre integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  b public.baux; v_dpe text; v_date date; v_trim integer; n public.indices; a public.indices; v_nouveau integer; v_code text;
begin
  select * into b from public.baux where id = p_bail;
  if b.id is null or not private.peut_lire(b.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if b.statut <> 'actif' then
    return jsonb_build_object('possible', false, 'code', 'bail_termine', 'message', 'Ce bail est terminé.');
  end if;
  if b.type not in ('vide', 'meuble', 'etudiant', 'commercial') then
    return jsonb_build_object('possible', false, 'code', 'type_bail', 'message',
      case when b.type = 'mobilite' then 'Le loyer d''un bail mobilité ne se révise pas en cours de bail.'
           else 'La révision automatique concerne les baux d''habitation (IRL) et les baux commerciaux (ILC). Les baux professionnels (ILAT) arrivent prochainement.' end);
  end if;
  v_code := case when b.type = 'commercial' then 'ILC' else 'IRL' end;
  if not b.revision_clause then
    return jsonb_build_object('possible', false, 'code', 'sans_clause', 'message', 'Ce bail ne prévoit pas de révision annuelle du loyer.');
  end if;
  v_date := b.prochaine_revision;
  while (v_date + interval '1 year')::date <= current_date loop
    v_date := (v_date + interval '1 year')::date;
  end loop;
  if v_date > current_date then
    return jsonb_build_object('possible', false, 'code', 'trop_tot', 'date_revision', v_date, 'indice_code', v_code, 'message',
      'La prochaine révision est possible à partir du ' || to_char(v_date, 'DD/MM/YYYY') || '.');
  end if;
  v_trim := coalesce(p_trimestre, b.irl_trimestre);
  if v_trim is null then
    return jsonb_build_object('possible', false, 'code', 'trimestre_manquant', 'date_revision', v_date, 'indice_code', v_code, 'message',
      'Indiquez le trimestre de référence de l''' || v_code || ' inscrit dans le bail.');
  end if;
  select * into n from public.indices where code = v_code and zone = 'metropole' and trimestre = v_trim and publie_le <= v_date
   order by annee desc limit 1;
  select * into a from public.indices where code = v_code and zone = 'metropole' and trimestre = v_trim and annee = n.annee - 1;
  if n.annee is null or a.annee is null then
    return jsonb_build_object('possible', false, 'code', 'indice_manquant', 'date_revision', v_date, 'trimestre', v_trim, 'indice_code', v_code, 'message',
      'L''indice (' || v_code || ') du ' || v_trim || case when v_trim = 1 then 'er' else 'e' end || ' trimestre nécessaire à cette révision n''est pas encore enregistré.');
  end if;
  v_nouveau := round(b.loyer_cents * n.valeur / a.valeur);
  -- Le gel des loyers F et G est propre au logement : un local commercial n'est jamais concerné.
  v_dpe := case when v_code = 'IRL' then (select coalesce(dpe_classe, '') from public.lots where id = b.lot_id) else '' end;
  return jsonb_build_object(
    'possible', not (v_nouveau > b.loyer_cents and v_dpe in ('F', 'G')),
    'code', case when v_nouveau > b.loyer_cents and v_dpe in ('F', 'G') then 'gel_dpe' else 'ok' end,
    'message', case when v_nouveau > b.loyer_cents and v_dpe in ('F', 'G')
      then 'Loyer gelé : ce logement est classé ' || v_dpe || '. Le loyer d''un logement classé F ou G ne peut pas être augmenté.' end,
    'date_revision', v_date, 'trimestre', v_trim, 'annee_ancienne', a.annee, 'annee_nouvelle', n.annee, 'indice_code', v_code,
    'indice_ancien', a.valeur, 'indice_nouveau', n.valeur,
    'ancien_loyer_cents', b.loyer_cents, 'nouveau_loyer_cents', v_nouveau);
end $$;

create or replace function public.appliquer_revision(p_bail uuid, p_trimestre integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b public.baux; s jsonb; v_id uuid;
begin
  select * into b from public.baux where id = p_bail for update;
  if b.id is null or not private.peut_gerer(b.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  s := public.simuler_revision(p_bail, p_trimestre);
  if not (s ->> 'possible')::boolean then
    raise exception '%', s ->> 'message' using errcode = 'GF030';
  end if;
  insert into public.revisions (organisation_id, bail_id, date_revision, trimestre, annee_ancienne, annee_nouvelle,
                                indice_ancien, indice_nouveau, ancien_loyer_cents, nouveau_loyer_cents, indice_code, created_by)
  values (b.organisation_id, b.id, (s ->> 'date_revision')::date, (s ->> 'trimestre')::integer, (s ->> 'annee_ancienne')::integer,
          (s ->> 'annee_nouvelle')::integer, (s ->> 'indice_ancien')::numeric, (s ->> 'indice_nouveau')::numeric,
          b.loyer_cents, (s ->> 'nouveau_loyer_cents')::integer, s ->> 'indice_code', (select auth.uid()))
  returning id into v_id;
  update public.baux set loyer_cents = (s ->> 'nouveau_loyer_cents')::integer, irl_trimestre = (s ->> 'trimestre')::integer,
         prochaine_revision = ((s ->> 'date_revision')::date + interval '1 year')::date
   where id = p_bail;
  perform private.recalculer_loyers_a_venir(p_bail, 'Révision du loyer');
  return v_id;
end $$;

create or replace view public.revisions_a_faire with (security_invoker = true) as
  select b.id as bail_id, b.organisation_id, b.lot_id, b.loyer_cents, b.prochaine_revision, b.irl_trimestre
    from public.baux b
   where b.statut = 'actif' and b.revision_clause and not b.est_demo
     and b.type in ('vide', 'meuble', 'etudiant', 'commercial') and b.prochaine_revision <= current_date;
