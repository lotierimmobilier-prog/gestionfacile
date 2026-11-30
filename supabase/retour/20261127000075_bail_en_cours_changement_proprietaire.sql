-- Retour arrière de 20261127000075 : rend à rattacher_lot son contrôle d'origine (tout bail non démo bloque le
-- changement de mandat), puis retire la fonction d'aide. Aucune donnée n'a été modifiée par la migration.
-- À jouer à la main, jamais au démarrage. Sans begin/commit : l'appelant choisit la transaction.
create or replace function public.rattacher_lot(p_lot uuid, p_mandat uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.lots where id = p_lot;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if p_mandat is not null and not exists (select 1 from public.mandats where id = p_mandat and organisation_id = v_org) then
    raise exception 'Mandat introuvable.' using errcode = 'GF040';
  end if;
  if exists (select 1 from public.baux where lot_id = p_lot and not est_demo) then
    raise exception 'Ce logement a déjà une location : son mandat ne se change plus ici.' using errcode = 'GF040';
  end if;
  update public.lots set mandat_id = p_mandat where id = p_lot;
end $$;

drop function if exists private.bail_en_cours(public.bail_statut, date);
