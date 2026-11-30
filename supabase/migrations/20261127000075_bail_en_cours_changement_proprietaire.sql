-- Statuts cohérents logement / location : « une location en cours » ne compte que les baux NON terminés.
--
-- Bug corrigé : la fiche d'un logement dont la location est « Terminée » (le logement est donc « Vacant »)
-- affichait « Une location est déjà en cours : le propriétaire ne se change plus », et rattacher_lot refusait le
-- changement de mandat, parce que le contrôle regardait n'importe quel bail du logement, terminé ou non.
--
-- Règle (une seule définition) : un bail est EN COURS quand son statut est « actif » ET que sa date de sortie
-- est vide ou n'est pas passée (un bail qui se termine aujourd'hui est encore en cours jusqu'à ce soir,
-- comme dans terminer_bail qui ne passe en « terminé » que si la date de fin est strictement passée).
--
-- Migration ADDITIVE : une fonction d'aide neuve et un create or replace de rattacher_lot ; comportement
-- inchangé hors du bug (mêmes droits, mêmes messages, même code GF040). Aucune donnée n'est touchée.
-- Codes réservés à ce lot (GF340 à GF349) : aucun n'est nécessaire ici.
-- Retour arrière : supabase/retour/20261127000075_bail_en_cours_changement_proprietaire.sql

create or replace function private.bail_en_cours(p_statut public.bail_statut, p_date_fin date) returns boolean
language sql stable set search_path = '' as $$
  select p_statut = 'actif' and (p_date_fin is null or p_date_fin >= current_date)
$$;

create or replace function public.rattacher_lot(p_lot uuid, p_mandat uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.lots where id = p_lot;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if p_mandat is not null and not exists (select 1 from public.mandats where id = p_mandat and organisation_id = v_org) then
    raise exception 'Mandat introuvable.' using errcode = 'GF040';
  end if;
  -- Seule une location EN COURS fige le propriétaire : un bail terminé ne l'empêche plus de changer.
  if exists (select 1 from public.baux where lot_id = p_lot and not est_demo and private.bail_en_cours(statut, date_fin)) then
    raise exception 'Ce logement a déjà une location : son mandat ne se change plus ici.' using errcode = 'GF040';
  end if;
  update public.lots set mandat_id = p_mandat where id = p_lot;
end $$;
