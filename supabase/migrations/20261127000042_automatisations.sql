-- =============================================================================
-- Automatisations de nuit : alerte de retard, rapprochement automatique des virements sûrs, révision automatique des loyers,
-- envoi par e-mail de la lettre de révision et du décompte de sortie.
-- -----------------------------------------------------------------------------
-- Le passage de nuit agit « au nom du titulaire du compte » (private.agir_comme_proprietaire) pour réutiliser les fonctions
-- métier à l'identique (paiement et écriture comptable, simulation et application de la révision) au lieu d'en recopier le calcul.
-- Ces fonctions ne sont jamais appelables par un utilisateur : clé de service seulement. Rapprochement et révision automatiques
-- sont DÉSACTIVÉS par défaut ; chacun laisse sa marque (colonne « automatique ») et reste annulable comme une saisie manuelle.
-- Code : GF240.
-- =============================================================================

alter table public.reglages_alertes
  add column prevenir_retard    boolean not null default true,
  add column rapprochement_auto boolean not null default false,
  add column revision_auto      boolean not null default false;
alter table public.releves_lignes add column automatique boolean not null default false;
alter table public.revisions add column automatique boolean not null default false;

create function public.regler_automatisations(p_org uuid, p_retard boolean, p_rapprochement boolean, p_revision boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if coalesce(p_revision, false) then perform private.exiger_fonctionnalite(p_org, 'envois_automatiques'); end if;
  insert into public.reglages_alertes (organisation_id, prevenir_retard, rapprochement_auto, revision_auto)
  values (p_org, coalesce(p_retard, true), coalesce(p_rapprochement, false), coalesce(p_revision, false))
  on conflict (organisation_id) do update set prevenir_retard = excluded.prevenir_retard, rapprochement_auto = excluded.rapprochement_auto,
    revision_auto = excluded.revision_auto, updated_by = (select auth.uid()), updated_at = now();
end $$;

-- Agit au nom du titulaire du compte, le temps de la transaction.
create function private.agir_comme_proprietaire(p_org uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  select user_id into v_user from public.organisation_membres where organisation_id = p_org and role = 'proprietaire' order by created_at limit 1;
  if v_user is null then raise exception 'Ce compte n''a pas de titulaire.' using errcode = 'GF240'; end if;
  perform set_config('request.jwt.claim.sub', v_user::text, true);
  return v_user;
end $$;

-- ---- Alerte de retard : une fois par échéance --------------------------------------------------------------------------------
create table public.retards_annonces (
  echeance_id uuid primary key,
  annonce_le  timestamptz not null default now()
);
-- Les retards déjà là ne sont pas annoncés rétroactivement.
insert into public.retards_annonces (echeance_id) select id from public.echeances_etat where en_retard;
alter table public.retards_annonces enable row level security;
revoke all on public.retards_annonces from anon, authenticated;
grant all on public.retards_annonces to service_role;

create function public.retards_a_annoncer() returns table (echeance_id uuid, organisation_id uuid, bail_id uuid, reste_cents integer, date_echeance date)
language sql stable security definer set search_path = '' as $$
  select e.id, e.organisation_id, e.bail_id, e.reste_cents, e.date_echeance
    from public.echeances_etat e
    join public.baux b on b.id = e.bail_id and b.statut = 'actif' and not b.est_demo
   where e.en_retard and e.nature = 'loyer'
     and not exists (select 1 from public.retards_annonces a where a.echeance_id = e.id)
     and coalesce((select r.prevenir_retard from public.reglages_alertes r where r.organisation_id = e.organisation_id), true)
   order by e.organisation_id, e.date_echeance
   limit 500
$$;
create function public.marquer_retards_annonces(p_ids uuid[]) returns void
language sql security definer set search_path = '' as $$
  insert into public.retards_annonces (echeance_id) select unnest(p_ids) on conflict do nothing
$$;

-- ---- Rapprochement automatique ---------------------------------------------------------------------------------------------
-- Entrées à traiter des comptes qui l'ont demandé. Une entrée déjà rapprochée automatiquement puis libérée (paiement annulé) n'est
-- jamais reprise : l'annulation est une décision du bailleur.
create function public.rapprochements_auto_a_faire() returns table (ligne_id uuid, organisation_id uuid, date_operation date, libelle text, montant_cents integer)
language sql stable security definer set search_path = '' as $$
  select l.id, l.organisation_id, l.date_operation, l.libelle, l.montant_cents
    from public.releves_lignes l
    join public.reglages_alertes r on r.organisation_id = l.organisation_id and r.rapprochement_auto
   where l.statut = 'a_traiter' and not l.automatique
   order by l.organisation_id, l.date_operation
   limit 500
$$;

create function public.rapprocher_ligne_auto(p_ligne uuid, p_bail uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare l public.releves_lignes; b public.baux; v_paiement uuid;
begin
  select * into l from public.releves_lignes where id = p_ligne for update;
  if l.id is null or l.statut <> 'a_traiter' or l.automatique then return null; end if;
  if not exists (select 1 from public.reglages_alertes where organisation_id = l.organisation_id and rapprochement_auto) then return null; end if;
  select * into b from public.baux where id = p_bail;
  if b.id is null or b.organisation_id <> l.organisation_id or b.statut <> 'actif' or b.est_demo then return null; end if;
  -- Un paiement saisi à la main qui ressemble : c'est à une personne de trancher.
  if (private.paiement_semblable(p_bail, l.montant_cents, l.date_operation)).id is not null then return null; end if;
  -- Même somme à trois jours près dans un autre relevé (fichier et banque lus tous deux, ou deux locataires au même loyer) : doute, donc personne ne tranche à sa place.
  if exists (select 1 from public.releves_lignes x where x.organisation_id = l.organisation_id and x.id <> l.id and x.statut <> 'ignore'
               and x.montant_cents = l.montant_cents and x.date_operation between l.date_operation - 3 and l.date_operation + 3) then return null; end if;
  perform private.agir_comme_proprietaire(l.organisation_id);
  v_paiement := public.enregistrer_paiement(p_bail, l.montant_cents, least(l.date_operation, current_date), 'virement', 'locataire',
                                            'Rapprochement automatique : ' || left(l.libelle, 100));
  update public.releves_lignes set statut = 'rapproche', bail_id = p_bail, paiement_id = v_paiement, traite_par = null, traite_le = now(), automatique = true where id = p_ligne;
  return v_paiement;
end $$;

-- ---- Révision automatique ------------------------------------------------------------------------------------------------
create function public.revisions_auto_a_faire() returns table (bail_id uuid, organisation_id uuid)
language sql stable security definer set search_path = '' as $$
  select v.bail_id, v.organisation_id from public.revisions_a_faire v
    join public.reglages_alertes r on r.organisation_id = v.organisation_id and r.revision_auto
   where private.offre_comprend(v.organisation_id, 'envois_automatiques')
   limit 200
$$;

-- Applique la révision si elle est possible (indice publié, clause, pas de gel) ; sinon ne fait rien et la révision reste à faire à la main.
create function public.appliquer_revision_auto(p_bail uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare b public.baux; v_id uuid;
begin
  select * into b from public.baux where id = p_bail;
  if b.id is null or b.statut <> 'actif' or b.est_demo then return null; end if;
  if not exists (select 1 from public.reglages_alertes where organisation_id = b.organisation_id and revision_auto) then return null; end if;
  perform private.agir_comme_proprietaire(b.organisation_id);
  if not coalesce((public.simuler_revision(p_bail, null) ->> 'possible')::boolean, false) then return null; end if;
  v_id := public.appliquer_revision(p_bail, null);
  update public.revisions set automatique = true where id = v_id;
  return v_id;
end $$;

-- ---- Envois : lettre de révision et décompte de sortie -----------------------------------------------------------------------
alter table public.envois_emails drop constraint envois_emails_nature_check;
alter table public.envois_emails add constraint envois_emails_nature_check check (nature in ('quittance', 'relance', 'avis', 'espace', 'document', 'revision', 'decompte'));

create or replace function public.tracer_envoi(p_bail uuid, p_nature text, p_reference uuid, p_destinataire text, p_objet text, p_reussi boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_id uuid;
begin
  select organisation_id into v_org from public.baux where id = p_bail;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if p_nature not in ('quittance', 'relance', 'avis', 'espace', 'document', 'revision', 'decompte')
     or p_nature in ('quittance', 'avis') and not exists (select 1 from public.echeances where id = p_reference and bail_id = p_bail)
     or p_nature = 'relance' and not exists (select 1 from public.relances where id = p_reference and bail_id = p_bail)
     or p_nature = 'espace' and p_reference <> p_bail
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

-- Lettres de révision appliquées automatiquement et pas encore envoyées (sept jours de fenêtre, trois essais).
create function public.revisions_a_envoyer() returns table (revision_id uuid, bail_id uuid, organisation_id uuid)
language sql stable security definer set search_path = '' as $$
  select r.id, r.bail_id, r.organisation_id from public.revisions r
   where r.automatique and r.annulee_le is null and r.created_at > now() - interval '7 days'
     and exists (select 1 from public.bail_parties bp join public.locataires l on l.id = bp.locataire_id where bp.bail_id = r.bail_id and nullif(btrim(l.email), '') is not null)
     and not exists (select 1 from public.envois_emails m where m.reference_id = r.id and m.nature = 'revision' and m.statut = 'envoye')
     and (select count(*) from public.envois_emails m where m.reference_id = r.id and m.nature = 'revision' and m.statut = 'echec') < 3
$$;

revoke execute on function public.regler_automatisations(uuid, boolean, boolean, boolean), public.retards_a_annoncer(), public.marquer_retards_annonces(uuid[]),
  public.rapprochements_auto_a_faire(), public.rapprocher_ligne_auto(uuid, uuid), public.revisions_auto_a_faire(), public.appliquer_revision_auto(uuid),
  public.revisions_a_envoyer(), private.agir_comme_proprietaire(uuid) from public, anon, authenticated;
grant execute on function public.regler_automatisations(uuid, boolean, boolean, boolean) to authenticated, service_role;
grant execute on function public.retards_a_annoncer(), public.marquer_retards_annonces(uuid[]), public.rapprochements_auto_a_faire(), public.rapprocher_ligne_auto(uuid, uuid),
  public.revisions_auto_a_faire(), public.appliquer_revision_auto(uuid), public.revisions_a_envoyer() to service_role;
