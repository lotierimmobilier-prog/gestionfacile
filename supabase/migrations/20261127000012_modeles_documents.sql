-- =============================================================================
-- Lot 6 — modèles de courriers personnalisés (offres Plus et Pro).
-- -----------------------------------------------------------------------------
-- Un compte peut réécrire le titre et le texte de ses trois lettres de relance.
-- Sans modèle enregistré, le texte d'origine du produit s'applique.
-- Un modèle emploie des variables entre doubles accolades ; {{montant}} est
-- obligatoire, pour qu'aucune lettre ne parte sans la somme réclamée.
-- Une relance enregistrée garde le texte qui avait cours ce jour-là : modifier
-- le modèle ensuite ne réécrit pas les lettres déjà faites. Code : GF071.
-- =============================================================================

create table public.modeles_documents (
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  code            text not null check (code in ('relance_1', 'relance_2', 'relance_3')),
  titre           text not null check (length(btrim(titre)) between 1 and 120),
  corps           text not null check (length(btrim(corps)) between 1 and 4000),
  updated_by      uuid default auth.uid(),
  updated_at      timestamptz not null default now(),
  primary key (organisation_id, code)
);
create trigger modeles_documents_journal after insert or update or delete on public.modeles_documents
  for each row execute function private.journaliser();

create function public.enregistrer_modele(p_org uuid, p_code text, p_titre text, p_corps text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_inconnue text;
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  perform private.exiger_fonctionnalite(p_org, 'modeles_personnalises');
  if p_code not in ('relance_1', 'relance_2', 'relance_3') then raise exception 'Ce modèle n''existe pas.' using errcode = 'GF071'; end if;
  if length(btrim(coalesce(p_titre, ''))) not between 1 and 120 then raise exception 'Donnez un titre à la lettre (120 caractères au plus).' using errcode = 'GF071'; end if;
  if length(btrim(coalesce(p_corps, ''))) not between 1 and 4000 then raise exception 'Le texte de la lettre est vide ou dépasse 4 000 caractères.' using errcode = 'GF071'; end if;
  if position('{{montant}}' in p_corps) = 0 then
    raise exception 'Le texte doit contenir {{montant}} : une relance indique toujours la somme réclamée.' using errcode = 'GF071';
  end if;
  select m[1] into v_inconnue from regexp_matches(p_corps, '\{\{([^{}]*)\}\}', 'g') m
   where m[1] not in ('locataire', 'logement', 'montant', 'depuis', 'bailleur', 'date') limit 1;
  if v_inconnue is not null then
    raise exception 'La variable {{%}} n''existe pas. Variables possibles : locataire, logement, montant, depuis, bailleur, date.', v_inconnue using errcode = 'GF071';
  end if;
  insert into public.modeles_documents (organisation_id, code, titre, corps, updated_by)
  values (p_org, p_code, btrim(p_titre), btrim(p_corps), (select auth.uid()))
  on conflict (organisation_id, code) do update set titre = excluded.titre, corps = excluded.corps, updated_by = excluded.updated_by, updated_at = now();
end $$;

-- Revenir au texte d'origine du produit.
create function public.retablir_modele(p_org uuid, p_code text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  delete from public.modeles_documents where organisation_id = p_org and code = p_code;
end $$;

-- La relance garde le texte personnalisé en vigueur à sa date (vide : texte d'origine).
alter table public.relances add column modele_titre text, add column modele_corps text;

create or replace function public.enregistrer_relance(p_bail uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; r jsonb; v_id uuid; v_titre text; v_corps text;
begin
  select organisation_id into v_org from public.baux where id = p_bail for update;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  r := private.relance_due(p_bail);
  if r is null then raise exception 'Aucune relance n''est à faire pour cette location aujourd''hui.' using errcode = 'GF070'; end if;
  -- Un modèle n'est repris que si l'offre le comprend encore.
  select m.titre, m.corps into v_titre, v_corps from public.modeles_documents m
   where m.organisation_id = v_org and m.code = 'relance_' || (r ->> 'niveau')
     and exists (select 1 from public.abonnements a join public.plan_fonctionnalites pf on pf.plan_code = a.plan_code
                  where a.organisation_id = v_org and pf.fonctionnalite_code = 'modeles_personnalises'
                    and a.statut in ('actif', 'essai') and (a.statut <> 'essai' or a.essai_fin >= current_date));
  insert into public.relances (organisation_id, bail_id, niveau, jours_retard, reste_cents, impaye_depuis, created_by, modele_titre, modele_corps)
  values (v_org, p_bail, (r ->> 'niveau')::integer, (r ->> 'jours_retard')::integer, (r ->> 'reste_cents')::integer, (r ->> 'impaye_depuis')::date, (select auth.uid()), v_titre, v_corps)
  returning id into v_id;
  return v_id;
end $$;

alter table public.modeles_documents enable row level security;
revoke all on public.modeles_documents from anon, authenticated;
grant select on public.modeles_documents to authenticated;
grant all on public.modeles_documents to service_role;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function public.espace_locataire(text) to anon;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;
create policy modeles_documents_lecture on public.modeles_documents for select to authenticated using (private.peut_lire(organisation_id));
