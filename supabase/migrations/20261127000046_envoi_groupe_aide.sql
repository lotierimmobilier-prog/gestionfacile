-- =============================================================================
-- Envoi groupé du 25 : la quittance du mois et l'appel de loyer du mois suivant, dans UN SEUL PDF, avec l'aide au logement (CAF ou MSA) prévisionnelle.
-- -----------------------------------------------------------------------------
-- * L'aide au logement d'un bail : organisme, dernier montant connu, date. Un paiement reçu de la CAF (payeur « caf ») met le montant à jour tout seul :
--   le dernier montant sert de prévision pour le mois suivant. On peut aussi le saisir à la main.
-- * Option du compte (offres Plus et Pro) : envoi groupé le 25 de chaque mois. Quand elle est active, l'avis d'échéance et la quittance séparés
--   ne partent plus (le PDF groupé les remplace). Un envoi réussi ne revient jamais pour le mois ; un échec est retenté trois fois au plus.
-- Code : GF270.
-- =============================================================================

alter table public.baux
  add column aide_organisme text check (aide_organisme in ('caf', 'msa')),
  add column aide_cents     integer not null default 0 check (aide_cents >= 0),
  add column aide_maj_le    date;
alter table public.reglages_envois add column groupe_25 boolean not null default false;

-- Le dernier montant versé par la CAF devient la prévision du mois suivant.
create function private.retenir_aide() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.baux set aide_cents = new.montant_cents, aide_maj_le = new.date_paiement, aide_organisme = coalesce(aide_organisme, 'caf')
   where id = new.bail_id and (aide_maj_le is null or new.date_paiement >= aide_maj_le);
  return null;
end $$;
create trigger paiements_retenir_aide after insert on public.paiements
  for each row when (new.payeur = 'caf' and new.objet = 'loyer') execute function private.retenir_aide();

create function public.regler_aide_logement(p_bail uuid, p_organisme text, p_cents integer) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.baux where id = p_bail;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if coalesce(p_cents, 0) < 0 or coalesce(p_cents, 0) > 300000 then raise exception 'Le montant de l''aide doit se situer entre 0 et 3 000 € par mois.' using errcode = 'GF270'; end if;
  if coalesce(p_cents, 0) > 0 and (p_organisme is null or p_organisme not in ('caf', 'msa')) then raise exception 'Indiquez si l''aide vient de la CAF ou de la MSA.' using errcode = 'GF270'; end if;
  update public.baux set aide_cents = coalesce(p_cents, 0), aide_organisme = case when coalesce(p_cents, 0) > 0 then p_organisme end, aide_maj_le = current_date where id = p_bail;
end $$;

create function public.regler_envoi_groupe(p_org uuid, p_actif boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if coalesce(p_actif, false) then perform private.exiger_fonctionnalite(p_org, 'envois_automatiques'); end if;
  insert into public.reglages_envois (organisation_id, groupe_25, actif_depuis) values (p_org, coalesce(p_actif, false), case when coalesce(p_actif, false) then current_date end)
  on conflict (organisation_id) do update set groupe_25 = excluded.groupe_25,
    actif_depuis = case when excluded.groupe_25 then coalesce(public.reglages_envois.actif_depuis, current_date) else public.reglages_envois.actif_depuis end,
    updated_by = (select auth.uid()), updated_at = now();
end $$;

alter table public.envois_emails drop constraint envois_emails_nature_check;
alter table public.envois_emails add constraint envois_emails_nature_check check (nature in ('quittance', 'relance', 'avis', 'espace', 'document', 'revision', 'decompte', 'groupe'));

-- L'envoi groupé remplace l'avis et la quittance séparés des comptes qui l'ont choisi.
create or replace function public.envois_auto_a_faire() returns table (nature text, bail_id uuid, organisation_id uuid, echeance_id uuid)
language sql stable security definer set search_path = '' as $$
  with base as (
    select e.id as echeance_id, e.bail_id, e.organisation_id, e.date_echeance, e.periode_debut, e.statut, e.reste_cents, s.avis_echeance, s.avis_jours, s.quittance_auto, s.actif_depuis
      from public.echeances_etat e
      join public.reglages_envois s on s.organisation_id = e.organisation_id and not s.groupe_25
      join public.baux b on b.id = e.bail_id and b.statut = 'actif' and not b.est_demo
     where e.nature = 'loyer' and s.actif_depuis is not null and private.offre_comprend(e.organisation_id, 'envois_automatiques')
       -- Un locataire sans adresse e-mail n'est pas concerné.
       and exists (select 1 from public.bail_parties bp join public.locataires l on l.id = bp.locataire_id where bp.bail_id = e.bail_id and nullif(btrim(l.email), '') is not null)
  )
  select 'avis'::text, bail_id, organisation_id, echeance_id from base x
   where avis_echeance and reste_cents > 100 and date_echeance between current_date and current_date + avis_jours and date_echeance >= actif_depuis
     and not exists (select 1 from public.envois_emails m where m.reference_id = x.echeance_id and m.nature = 'avis' and m.statut = 'envoye')
     and (select count(*) from public.envois_emails m where m.reference_id = x.echeance_id and m.nature = 'avis' and m.statut = 'echec') < 3
  union all
  select 'quittance'::text, bail_id, organisation_id, echeance_id from base x
   where quittance_auto and statut = 'paye' and periode_debut >= date_trunc('month', actif_depuis)::date
     and not exists (select 1 from public.envois_emails m where m.reference_id = x.echeance_id and m.nature = 'quittance' and m.statut = 'envoye')
     and (select count(*) from public.envois_emails m where m.reference_id = x.echeance_id and m.nature = 'quittance' and m.statut = 'echec') < 3
$$;


-- Génère les échéances du mois suivant pour tous les baux (passage de nuit) : l'appel du 25 en a besoin.
create function public.generer_echeances_toutes() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_nb integer := 0; r record;
begin
  for r in select id from public.baux where statut = 'actif' and not est_demo loop
    v_nb := v_nb + private.generer_echeances_bail(r.id, current_date + 14);
  end loop;
  return v_nb;
end $$;

-- Baux à servir : à partir du 25 (heure de Paris), pas encore servis ce mois-ci. `p_aujourdhui` ne sert qu'aux essais.
create function public.envois_groupes_a_faire(p_aujourdhui date default null) returns table (bail_id uuid, organisation_id uuid, echeance_courante uuid, echeance_suivante uuid)
language sql stable security definer set search_path = '' as $$
  with jour as (select coalesce(p_aujourdhui, (now() at time zone 'Europe/Paris')::date) as d)
  select b.id, b.organisation_id, c.id, n.id
    from public.baux b
    cross join jour j
    join public.reglages_envois s on s.organisation_id = b.organisation_id and s.groupe_25 and s.actif_depuis is not null and s.actif_depuis <= j.d
    join public.echeances n on n.bail_id = b.id and n.nature = 'loyer' and n.periode_debut = (date_trunc('month', j.d) + interval '1 month')::date
    left join public.echeances c on c.bail_id = b.id and c.nature = 'loyer' and c.periode_debut = date_trunc('month', j.d)::date
   where b.statut = 'actif' and not b.est_demo and extract(day from j.d) >= 25
     and private.offre_comprend(b.organisation_id, 'envois_automatiques')
     and exists (select 1 from public.bail_parties bp join public.locataires l on l.id = bp.locataire_id where bp.bail_id = b.id and nullif(btrim(l.email), '') is not null)
     and not exists (select 1 from public.envois_emails m where m.bail_id = b.id and m.nature = 'groupe' and m.statut = 'envoye' and (m.created_at at time zone 'Europe/Paris')::date >= date_trunc('month', j.d)::date)
     and (select count(*) from public.envois_emails m where m.bail_id = b.id and m.nature = 'groupe' and m.statut = 'echec' and (m.created_at at time zone 'Europe/Paris')::date >= date_trunc('month', j.d)::date) < 3
$$;

revoke execute on function public.regler_aide_logement(uuid, text, integer), public.regler_envoi_groupe(uuid, boolean), public.generer_echeances_toutes(), public.envois_groupes_a_faire(date) from public, anon, authenticated;
grant execute on function public.regler_aide_logement(uuid, text, integer), public.regler_envoi_groupe(uuid, boolean) to authenticated, service_role;
grant execute on function public.generer_echeances_toutes(), public.envois_groupes_a_faire(date) to service_role;
revoke execute on function public.envois_auto_a_faire() from authenticated;
