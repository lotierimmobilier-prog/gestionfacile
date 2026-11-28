-- =============================================================================
-- Relances : quatre niveaux, et leur envoi automatique.
-- -----------------------------------------------------------------------------
-- Calendrier, compté depuis l'échéance du plus ancien loyer impayé :
--   J+6 relance simple, J+12 seconde relance, J+15 dernier rappel,
--   J+30 mise en demeure, à poster en lettre recommandée avec avis de réception.
-- Ces délais sont une pratique de gestion, pas une règle de loi : ils vivent en
-- table. Les trois premiers niveaux partent par e-mail ; la mise en demeure est
-- préparée, et le bailleur note le recommandé une fois posté.
-- L'envoi automatique (offres Plus et Pro) est une option du compte, désactivée
-- par défaut. Il est lancé chaque jour par le serveur. Code : GF070.
-- =============================================================================

create table public.relances_niveaux (
  niveau     integer primary key check (niveau between 1 and 4),
  jours      integer not null check (jours > 0),
  libelle    text not null,
  recommande boolean not null default false
);
insert into public.relances_niveaux values
  (1, 6, 'Relance simple', false), (2, 12, 'Seconde relance', false),
  (3, 15, 'Dernier rappel', false), (4, 30, 'Mise en demeure', true);
alter table public.relances_niveaux enable row level security;
revoke all on public.relances_niveaux from anon, authenticated;
grant select on public.relances_niveaux to authenticated;
grant all on public.relances_niveaux to service_role;
create policy relances_niveaux_lecture on public.relances_niveaux for select to authenticated using (true);

-- L'ancien niveau 3 (mise en demeure) devient le niveau 4.
alter table public.relances drop constraint relances_niveau_check;
alter table public.relances disable trigger user;
update public.relances set niveau = 4 where niveau = 3;
alter table public.relances enable trigger user;
alter table public.relances add constraint relances_niveau_check check (niveau between 1 and 4);
alter table public.modeles_documents drop constraint modeles_documents_code_check;
update public.modeles_documents set code = 'relance_4' where code = 'relance_3';
alter table public.modeles_documents add constraint modeles_documents_code_check check (code in ('relance_1', 'relance_2', 'relance_3', 'relance_4'));

create or replace function private.relance_due(p_bail uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_depuis date; v_reste bigint; v_jours integer; v_niveau integer; v_dernier integer;
begin
  select min(date_echeance), sum(reste_cents) into v_depuis, v_reste from public.echeances_etat where bail_id = p_bail and en_retard;
  if v_depuis is null then return null; end if;
  v_jours := current_date - v_depuis;
  select max(niveau) into v_niveau from public.relances_niveaux where jours <= v_jours;
  select max(niveau) into v_dernier from public.relances where bail_id = p_bail and impaye_depuis = v_depuis;
  if v_niveau is null or v_niveau <= coalesce(v_dernier, 0) then return null; end if;
  return jsonb_build_object('niveau', v_niveau, 'jours_retard', v_jours, 'reste_cents', v_reste, 'impaye_depuis', v_depuis,
    'recommande', (select recommande from public.relances_niveaux where niveau = v_niveau));
end $$;

-- L'offre du compte comprend-elle cette fonction ? (sans regarder qui demande)
create function private.offre_comprend(p_org uuid, p_code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.abonnements a join public.plan_fonctionnalites pf on pf.plan_code = a.plan_code
                  where a.organisation_id = p_org and pf.fonctionnalite_code = p_code
                    and a.statut in ('actif', 'essai') and (a.statut <> 'essai' or a.essai_fin >= current_date))
$$;

-- Création d'une relance, commune au clic du bailleur et au passage automatique.
alter table public.relances add column automatique boolean not null default false;
create function private.creer_relance(p_bail uuid, p_org uuid, p_auto boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r jsonb; v_id uuid; v_titre text; v_corps text;
begin
  r := private.relance_due(p_bail);
  if r is null then raise exception 'Aucune relance n''est à faire pour cette location aujourd''hui.' using errcode = 'GF070'; end if;
  select m.titre, m.corps into v_titre, v_corps from public.modeles_documents m
   where m.organisation_id = p_org and m.code = 'relance_' || (r ->> 'niveau') and private.offre_comprend(p_org, 'modeles_personnalises');
  insert into public.relances (organisation_id, bail_id, niveau, jours_retard, reste_cents, impaye_depuis, created_by, modele_titre, modele_corps, automatique)
  values (p_org, p_bail, (r ->> 'niveau')::integer, (r ->> 'jours_retard')::integer, (r ->> 'reste_cents')::integer, (r ->> 'impaye_depuis')::date,
          (select auth.uid()), v_titre, v_corps, p_auto)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.enregistrer_relance(p_bail uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.baux where id = p_bail for update;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  return private.creer_relance(p_bail, v_org, false);
end $$;

create or replace function public.enregistrer_modele(p_org uuid, p_code text, p_titre text, p_corps text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_inconnue text;
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  perform private.exiger_fonctionnalite(p_org, 'modeles_personnalises');
  if p_code not in ('relance_1', 'relance_2', 'relance_3', 'relance_4') then raise exception 'Ce modèle n''existe pas.' using errcode = 'GF071'; end if;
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

-- Option du compte : relances automatiques -------------------------------------------------------
create table public.reglages_relances (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  automatique     boolean not null default false,
  updated_by      uuid default auth.uid(),
  updated_at      timestamptz not null default now()
);
create trigger reglages_relances_journal after insert or update on public.reglages_relances for each row execute function private.journaliser();

create function public.regler_relances_auto(p_org uuid, p_actif boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if p_actif then perform private.exiger_fonctionnalite(p_org, 'envois_automatiques'); end if;
  insert into public.reglages_relances (organisation_id, automatique, updated_by) values (p_org, p_actif, (select auth.uid()))
  on conflict (organisation_id) do update set automatique = excluded.automatique, updated_by = excluded.updated_by, updated_at = now();
end $$;

-- Passage quotidien du serveur : ce qu'il y a à relancer dans les comptes qui l'ont demandé.
create function public.relances_auto_a_faire() returns table (bail_id uuid, organisation_id uuid)
language sql stable security definer set search_path = '' as $$
  select b.id, b.organisation_id from public.baux b join public.reglages_relances g on g.organisation_id = b.organisation_id and g.automatique
   where not b.est_demo and private.offre_comprend(b.organisation_id, 'envois_automatiques') and private.relance_due(b.id) is not null
$$;

create function public.enregistrer_relance_auto(p_bail uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select b.organisation_id into v_org from public.baux b join public.reglages_relances g on g.organisation_id = b.organisation_id and g.automatique
   where b.id = p_bail and not b.est_demo and private.offre_comprend(b.organisation_id, 'envois_automatiques') for update of b;
  if v_org is null then raise exception 'Les relances automatiques ne sont pas actives pour cette location.' using errcode = 'GF070'; end if;
  return private.creer_relance(p_bail, v_org, true);
end $$;

-- Mise en demeure : le bailleur note le recommandé une fois posté -------------------------------
create table public.relances_recommandes (
  relance_id      uuid primary key references public.relances (id) on delete cascade,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  poste_le        date not null,
  numero          text check (length(numero) <= 40),
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);
create trigger relances_recommandes_journal after insert on public.relances_recommandes for each row execute function private.journaliser();

create function public.noter_recommande(p_relance uuid, p_date date, p_numero text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.relances;
begin
  select * into r from public.relances where id = p_relance;
  if r.id is null or not private.peut_gerer(r.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if not (select recommande from public.relances_niveaux where niveau = r.niveau) then
    raise exception 'Seule la mise en demeure s''envoie en recommandé.' using errcode = 'GF070';
  end if;
  if p_date is null or p_date < r.date_relance or p_date > current_date then
    raise exception 'La date de dépôt se situe entre la date de la lettre et aujourd''hui.' using errcode = 'GF070';
  end if;
  if exists (select 1 from public.relances_recommandes where relance_id = p_relance) then
    raise exception 'Le recommandé de cette lettre est déjà noté.' using errcode = 'GF070';
  end if;
  insert into public.relances_recommandes (relance_id, organisation_id, poste_le, numero, created_by)
  values (p_relance, r.organisation_id, p_date, nullif(btrim(p_numero), ''), (select auth.uid()));
end $$;

alter table public.reglages_relances enable row level security;
alter table public.relances_recommandes enable row level security;
revoke all on public.reglages_relances, public.relances_recommandes from anon, authenticated;
grant select on public.reglages_relances, public.relances_recommandes to authenticated;
grant all on public.reglages_relances, public.relances_recommandes to service_role;
create policy reglages_relances_lecture on public.reglages_relances for select to authenticated using (private.peut_lire(organisation_id));
create policy relances_recommandes_lecture on public.relances_recommandes for select to authenticated using (private.peut_lire(organisation_id));
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function public.espace_locataire(text) to anon;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;
-- Réservé au passage quotidien du serveur.
revoke execute on function public.relances_auto_a_faire(), public.enregistrer_relance_auto(uuid) from authenticated;
