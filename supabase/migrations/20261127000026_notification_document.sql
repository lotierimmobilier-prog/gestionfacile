-- =============================================================================
-- Notification du locataire quand un document est partagé avec lui.
-- -----------------------------------------------------------------------------
-- L'e-mail part du serveur (comme les avis et les quittances) ; la base garde la trace de chaque tentative et dit au passage de
-- nuit quels documents partagés n'ont pas encore été annoncés (ceux qu'une liaison Signabail ou Constatio a partagés seule).
-- Un document n'est annoncé qu'une fois : un envoi réussi ne revient jamais, un échec est retenté trois fois au plus.
-- Code : GF090.
-- =============================================================================
alter table public.envois_emails drop constraint envois_emails_nature_check;
alter table public.envois_emails add constraint envois_emails_nature_check check (nature in ('quittance', 'relance', 'avis', 'espace', 'document'));

create or replace function public.tracer_envoi(p_bail uuid, p_nature text, p_reference uuid, p_destinataire text, p_objet text, p_reussi boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_id uuid;
begin
  select organisation_id into v_org from public.baux where id = p_bail;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if p_nature not in ('quittance', 'relance', 'avis', 'espace', 'document')
     or p_nature in ('quittance', 'avis') and not exists (select 1 from public.echeances where id = p_reference and bail_id = p_bail)
     or p_nature = 'relance' and not exists (select 1 from public.relances where id = p_reference and bail_id = p_bail)
     or p_nature = 'espace' and p_reference <> p_bail
     or p_nature = 'document' and not exists (select 1 from public.documents where id = p_reference and bail_id = p_bail and visible_locataire) then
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

-- Les documents partagés avec un locataire joignable et pas encore annoncés (clé de service seulement). Fenêtre de sept jours :
-- on n'écrit jamais au sujet d'un vieux document, et un envoi qui n'aboutit pas ne se retente pas indéfiniment.
create function public.documents_a_notifier() returns table (document_id uuid, bail_id uuid, organisation_id uuid)
language sql stable security definer set search_path = '' as $$
  select d.id, d.bail_id, d.organisation_id
    from public.documents d
    join public.baux b on b.id = d.bail_id and b.statut = 'actif' and not b.est_demo
   where d.visible_locataire and d.created_at > now() - interval '7 days'
     and exists (select 1 from public.bail_parties bp join public.locataires l on l.id = bp.locataire_id where bp.bail_id = d.bail_id and nullif(btrim(l.email), '') is not null)
     and not exists (select 1 from public.envois_emails m where m.reference_id = d.id and m.nature = 'document' and m.statut = 'envoye')
     and (select count(*) from public.envois_emails m where m.reference_id = d.id and m.nature = 'document' and m.statut = 'echec') < 3
   order by d.created_at limit 200
$$;
revoke execute on function public.documents_a_notifier() from public, anon, authenticated;
grant execute on function public.documents_a_notifier() to service_role;
