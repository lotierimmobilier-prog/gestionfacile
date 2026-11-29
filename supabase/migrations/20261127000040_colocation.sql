-- =============================================================================
-- Colocation : plusieurs locataires sur un même bail, avec la répartition du loyer entre eux.
-- -----------------------------------------------------------------------------
-- Un bail comptait toujours un seul locataire. On peut maintenant en ajouter (six au plus) ou en retirer (jamais le dernier). La répartition du loyer,
-- facultative, est en dix-millièmes (10 000 = 100 %) : la somme est toujours exactement 100 %, et elle suit les révisions de loyer sans être refaite.
-- Sans répartition, la colocation est solidaire : chacun est tenu de la totalité. Ajouter ou retirer un colocataire efface la répartition (elle est à refaire).
-- Les paiements restent rattachés au bail, pas à un colocataire. Code : GF230.
-- =============================================================================
alter table public.bail_parties add column quote_part_bp integer check (quote_part_bp between 1 and 10000);
create trigger bail_parties_journal after insert or update or delete on public.bail_parties for each row execute function private.journaliser();

create function public.ajouter_colocataire(p_bail uuid, p_locataire jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare b public.baux; v_loc uuid; v_n integer;
begin
  select * into b from public.baux where id = p_bail for update;
  if b.id is null or not private.peut_gerer(b.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if b.statut <> 'actif' then raise exception 'Ce bail est terminé : on n''y ajoute plus de locataire.' using errcode = 'GF230'; end if;
  select count(*) into v_n from public.bail_parties where bail_id = p_bail;
  if v_n >= 6 then raise exception 'Un bail compte six colocataires au plus.' using errcode = 'GF230'; end if;
  if p_locataire ? 'id' then
    select id into v_loc from public.locataires where id = (p_locataire ->> 'id')::uuid and organisation_id = b.organisation_id;
    if v_loc is null then raise exception 'Locataire introuvable.' using errcode = 'GF230'; end if;
  else
    if length(btrim(coalesce(p_locataire ->> 'nom', ''))) not between 1 and 120 then raise exception 'Indiquez le nom du colocataire.' using errcode = 'GF230'; end if;
    insert into public.locataires (organisation_id, civilite, prenom, nom, email, telephone, est_demo)
    values (b.organisation_id, p_locataire ->> 'civilite', coalesce(btrim(p_locataire ->> 'prenom'), ''), btrim(p_locataire ->> 'nom'),
            nullif(btrim(p_locataire ->> 'email'), ''), nullif(btrim(p_locataire ->> 'telephone'), ''), b.est_demo)
    returning id into v_loc;
  end if;
  if exists (select 1 from public.bail_parties where bail_id = p_bail and locataire_id = v_loc) then raise exception 'Cette personne est déjà au bail.' using errcode = 'GF230'; end if;
  insert into public.bail_parties (bail_id, locataire_id, organisation_id) values (p_bail, v_loc, b.organisation_id);
  update public.bail_parties set quote_part_bp = null where bail_id = p_bail;   -- la répartition est à refaire
  return v_loc;
end $$;

create function public.retirer_colocataire(p_bail uuid, p_locataire uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.baux;
begin
  select * into b from public.baux where id = p_bail for update;
  if b.id is null or not private.peut_gerer(b.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if (select count(*) from public.bail_parties where bail_id = p_bail) <= 1 then raise exception 'Le dernier locataire ne se retire pas : terminez le bail.' using errcode = 'GF230'; end if;
  delete from public.bail_parties where bail_id = p_bail and locataire_id = p_locataire;
  if not found then raise exception 'Cette personne n''est pas au bail.' using errcode = 'GF230'; end if;
  update public.bail_parties set quote_part_bp = null where bail_id = p_bail;
end $$;

-- Règle la répartition : un tableau [{locataire_id, bp}] qui couvre exactement les colocataires et totalise 10 000 ; vide ou nul, il l'efface (colocation solidaire).
create function public.regler_quotes_parts(p_bail uuid, p_parts jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.baux; e jsonb; v_somme integer := 0; v_n integer;
begin
  select * into b from public.baux where id = p_bail for update;
  if b.id is null or not private.peut_gerer(b.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if p_parts is null or jsonb_typeof(p_parts) <> 'array' or jsonb_array_length(p_parts) = 0 then
    update public.bail_parties set quote_part_bp = null where bail_id = p_bail;
    return;
  end if;
  select count(*) into v_n from public.bail_parties where bail_id = p_bail;
  if jsonb_array_length(p_parts) <> v_n then raise exception 'La répartition doit concerner chacun des colocataires.' using errcode = 'GF230'; end if;
  for e in select * from jsonb_array_elements(p_parts) loop
    if not exists (select 1 from public.bail_parties where bail_id = p_bail and locataire_id = (e ->> 'locataire_id')::uuid) then raise exception 'Cette personne n''est pas au bail.' using errcode = 'GF230'; end if;
    if coalesce((e ->> 'bp')::integer, 0) < 1 then raise exception 'Chaque colocataire doit avoir une part supérieure à zéro.' using errcode = 'GF230'; end if;
    v_somme := v_somme + (e ->> 'bp')::integer;
  end loop;
  if v_somme <> 10000 then raise exception 'La répartition doit totaliser 100 %%.' using errcode = 'GF230'; end if;
  if (select count(distinct e2 ->> 'locataire_id') from jsonb_array_elements(p_parts) e2) <> v_n then raise exception 'Un colocataire est cité deux fois.' using errcode = 'GF230'; end if;
  for e in select * from jsonb_array_elements(p_parts) loop
    update public.bail_parties set quote_part_bp = (e ->> 'bp')::integer where bail_id = p_bail and locataire_id = (e ->> 'locataire_id')::uuid;
  end loop;
end $$;

revoke execute on function public.ajouter_colocataire(uuid, jsonb), public.retirer_colocataire(uuid, uuid), public.regler_quotes_parts(uuid, jsonb) from public, anon;
grant execute on function public.ajouter_colocataire(uuid, jsonb), public.retirer_colocataire(uuid, uuid), public.regler_quotes_parts(uuid, jsonb) to authenticated, service_role;
