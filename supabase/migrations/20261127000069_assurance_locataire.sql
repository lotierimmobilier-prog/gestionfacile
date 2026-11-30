-- =============================================================================
-- Assurance habitation du locataire : suivi de l'attestation et rappel annuel. Code : GF073.
-- -----------------------------------------------------------------------------
-- Règle (Service-Public, fiche « Obligation du locataire : assurance habitation couvrant les risques locatifs », vérifiée le 16/04/2025) :
-- le locataire d'un bail d'habitation (bail mobilité compris) doit justifier de son assurance à la remise des clés, puis une fois par an,
-- à la demande du propriétaire. Cela ne vaut pas pour un garage, un bail commercial ou professionnel : seuls les baux d'habitation sont suivis.
--
-- * baux.assurance_fin : date jusqu'à laquelle l'attestation reçue est valable (vide = aucune attestation notée).
-- * Un rappel part par e-mail au locataire (option du compte, désactivée par défaut, offres avec envois automatiques) quand :
--     - aucune attestation n'est notée : 30 jours après le début du bail, puis à chaque date anniversaire ;
--     - une attestation est notée : 30 jours avant sa fin.
--   Au plus trois rappels par échéance, espacés de 14 jours au moins. Le rappel s'arrête dès qu'une nouvelle date de fin est notée.
--   Aucun rappel pour un bail qui se termine dans les 30 jours.
-- * La vue assurances_a_suivre alimente la liste « À faire » du tableau de bord (le bailleur voit ce qui lui manque, même sans envoi automatique).
-- Les 30 jours, 14 jours et 3 rappels sont des pratiques de gestion, pas des règles de loi.
-- =============================================================================

alter table public.baux add column assurance_fin date;
alter table public.reglages_alertes add column rappel_assurance boolean not null default false;

alter table public.envois_emails drop constraint envois_emails_nature_check;
alter table public.envois_emails add constraint envois_emails_nature_check check (nature in ('quittance', 'relance', 'avis', 'espace', 'document', 'revision', 'decompte', 'groupe', 'assurance'));

create or replace function public.tracer_envoi(p_bail uuid, p_nature text, p_reference uuid, p_destinataire text, p_objet text, p_reussi boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_id uuid;
begin
  select organisation_id into v_org from public.baux where id = p_bail;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if p_nature not in ('quittance', 'relance', 'avis', 'espace', 'document', 'revision', 'decompte', 'groupe', 'assurance')
     or p_nature in ('quittance', 'avis', 'groupe') and not exists (select 1 from public.echeances where id = p_reference and bail_id = p_bail)
     or p_nature = 'relance' and not exists (select 1 from public.relances where id = p_reference and bail_id = p_bail)
     or p_nature in ('espace', 'assurance') and p_reference <> p_bail
     or p_nature = 'document' and not exists (select 1 from public.documents where id = p_reference and bail_id = p_bail and visible_locataire)
     or p_nature = 'revision' and not exists (select 1 from public.revisions where id = p_reference and bail_id = p_bail)
     or p_nature = 'decompte' and not exists (select 1 from public.departs where id = p_reference and bail_id = p_bail) then
    raise exception 'Ce document n''appartient pas à cette location.' using errcode = 'GF090';
  end if;
  if lower(btrim(p_destinataire)) !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'L''adresse e-mail du destinataire n''est pas valable.' using errcode = 'GF090';
  end if;
  insert into public.envois_emails (organisation_id, bail_id, nature, reference_id, destinataire, objet, statut, created_by)
  values (v_org, p_bail, p_nature, p_reference, lower(btrim(p_destinataire)), left(p_objet, 200), case when p_reussi then 'envoye' else 'echec' end, (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

-- Noter (ou effacer, avec null) la date de fin de validité de l'attestation reçue.
create function public.noter_assurance(p_bail uuid, p_fin date) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.baux where id = p_bail for update;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if p_fin is not null and (p_fin < current_date - interval '1 year' or p_fin > current_date + interval '3 years') then
    raise exception 'La date de fin de l''attestation doit se situer entre il y a un an et dans trois ans.' using errcode = 'GF073';
  end if;
  update public.baux set assurance_fin = p_fin where id = p_bail;
end $$;

-- Option du compte : rappel automatique au locataire.
create function public.regler_rappel_assurance(p_org uuid, p_actif boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if p_actif then perform private.exiger_fonctionnalite(p_org, 'envois_automatiques'); end if;
  insert into public.reglages_alertes (organisation_id, rappel_assurance) values (p_org, coalesce(p_actif, false))
  on conflict (organisation_id) do update set rappel_assurance = excluded.rappel_assurance, updated_by = (select auth.uid()), updated_at = now();
end $$;

-- Les baux d'habitation en cours dont l'attestation est à demander ou à renouveler. `a_demander_des` : début de la période de rappel en cours.
create view public.assurances_a_suivre with (security_invoker = true) as
  select x.bail_id, x.organisation_id, x.assurance_fin, x.a_demander_des
    from (select b.id as bail_id, b.organisation_id, b.assurance_fin, b.date_fin,
                 case when b.assurance_fin is not null then b.assurance_fin - 30
                      else (b.date_debut + 30) + (extract(year from age(current_date, b.date_debut + 30))::integer * interval '1 year')::interval end::date as a_demander_des
            from public.baux b
           where b.statut = 'actif' and not b.est_demo and b.type::text in ('vide', 'meuble', 'mobilite', 'etudiant')) x
   where x.a_demander_des <= current_date and (x.date_fin is null or x.date_fin > current_date + 30);

-- Passage quotidien (clé de service seulement) : les locataires à qui rappeler leur attestation.
create function public.assurances_a_demander() returns table (bail_id uuid, organisation_id uuid)
language sql stable security definer set search_path = '' as $$
  select v.bail_id, v.organisation_id
    from public.assurances_a_suivre v
    join public.reglages_alertes g on g.organisation_id = v.organisation_id and g.rappel_assurance
   where private.offre_comprend(v.organisation_id, 'envois_automatiques')
     and exists (select 1 from public.bail_parties bp join public.locataires l on l.id = bp.locataire_id where bp.bail_id = v.bail_id and nullif(btrim(l.email), '') is not null)
     and (select count(*) from public.envois_emails m where m.bail_id = v.bail_id and m.nature = 'assurance' and m.statut = 'envoye'
            and (m.created_at at time zone 'Europe/Paris')::date >= v.a_demander_des) < 3
     and not exists (select 1 from public.envois_emails m where m.bail_id = v.bail_id and m.nature = 'assurance' and m.statut = 'envoye' and m.created_at > now() - interval '14 days')
     and (select count(*) from public.envois_emails m where m.bail_id = v.bail_id and m.nature = 'assurance' and m.statut = 'echec'
            and (m.created_at at time zone 'Europe/Paris')::date >= v.a_demander_des) < 3
$$;

revoke all on public.assurances_a_suivre from anon, authenticated;
grant select on public.assurances_a_suivre to authenticated, service_role;
revoke execute on function public.noter_assurance(uuid, date), public.regler_rappel_assurance(uuid, boolean), public.assurances_a_demander() from public, anon;
grant execute on function public.noter_assurance(uuid, date), public.regler_rappel_assurance(uuid, boolean) to authenticated, service_role;
grant execute on function public.assurances_a_demander() to service_role;
