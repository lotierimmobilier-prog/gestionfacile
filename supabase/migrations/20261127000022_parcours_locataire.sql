-- =============================================================================
-- Parcours du locataire : où payer, avis d'échéance et quittance automatiques, lien de l'espace par e-mail.
-- -----------------------------------------------------------------------------
-- 1. Coordonnées de paiement du loyer, pour TOUTES les offres : le locataire doit savoir où virer. Distinctes du compte
--    des prélèvements SEPA (édition Pro). L'IBAN est chiffré par le serveur ; la base ne le voit jamais en clair.
-- 2. Envois automatiques (offres Plus et Pro, désactivés par défaut) : l'avis d'échéance quelques jours avant la date, et la
--    quittance dès que le loyer est soldé. Seules les échéances postérieures à l'activation sont concernées : activer
--    l'option n'envoie jamais un lot de vieux documents. Chaque envoi laisse une trace et ne part qu'une fois.
-- Code : GF120.
-- =============================================================================
create table public.coordonnees_paiement (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  titulaire       text not null check (length(btrim(titulaire)) between 1 and 120),
  iban_chiffre    text not null,
  iban_fin        text not null,
  updated_by      uuid default auth.uid(),
  updated_at      timestamptz not null default now()
);
create trigger coordonnees_paiement_journal after insert or update on public.coordonnees_paiement for each row execute function private.journaliser();
create view public.coordonnees_paiement_visibles with (security_invoker = false) as
  select organisation_id, titulaire, iban_fin from public.coordonnees_paiement where private.peut_lire(organisation_id);

create function public.enregistrer_coordonnees_paiement(p_org uuid, p_titulaire text, p_iban_chiffre text, p_iban_fin text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if length(btrim(coalesce(p_titulaire, ''))) not between 1 and 120 then raise exception 'Indiquez le titulaire du compte.' using errcode = 'GF120'; end if;
  if length(coalesce(p_iban_chiffre, '')) < 20 or length(coalesce(p_iban_fin, '')) <> 4 then raise exception 'IBAN illisible.' using errcode = 'GF120'; end if;
  insert into public.coordonnees_paiement (organisation_id, titulaire, iban_chiffre, iban_fin)
  values (p_org, btrim(p_titulaire), p_iban_chiffre, p_iban_fin)
  on conflict (organisation_id) do update set titulaire = excluded.titulaire, iban_chiffre = excluded.iban_chiffre, iban_fin = excluded.iban_fin, updated_by = (select auth.uid()), updated_at = now();
end $$;

-- Ce que le locataire voit de ses échéances, avec le compte où payer (chiffré : seul le serveur d'application le lit).
create or replace function public.espace_locataire(p_jeton text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_bail uuid; b public.baux;
begin
  if length(coalesce(p_jeton, '')) < 48 then return null; end if;
  select bail_id into v_bail from public.acces_locataires where jeton_empreinte = private.empreinte(p_jeton) and revoque_le is null;
  if v_bail is null then return null; end if;
  select * into b from public.baux where id = v_bail;
  return jsonb_build_object(
    'bail_id', b.id, 'organisation_id', b.organisation_id,
    'bailleur', (select jsonb_build_object('nom', coalesce(m.raison_sociale, o.nom), 'adresse', coalesce(m.adresse, o.adresse),
                   'code_postal', coalesce(m.code_postal, o.code_postal), 'ville', coalesce(m.ville, o.ville), 'couleur', m.couleur)
                   from public.organisations o left join public.organisation_marque m on m.organisation_id = o.id where o.id = b.organisation_id),
    'paiement', (select jsonb_build_object('titulaire', c.titulaire, 'iban_chiffre', c.iban_chiffre) from public.coordonnees_paiement c where c.organisation_id = b.organisation_id),
    'locataire', (select string_agg(trim(lo.prenom || ' ' || lo.nom), ' et ') from public.bail_parties bp join public.locataires lo on lo.id = bp.locataire_id where bp.bail_id = b.id),
    'logement', (select jsonb_build_object('designation', l.designation, 'adresse', l.adresse, 'code_postal', l.code_postal, 'ville', l.ville) from public.lots l where l.id = b.lot_id),
    'loyer_cents', b.loyer_cents, 'charges_cents', b.charges_cents, 'mode_charges', b.mode_charges, 'date_debut', b.date_debut, 'date_fin', b.date_fin,
    'solde_cents', (select greatest(coalesce(sum(e.reste_cents), 0), 0) from public.echeances_etat e where e.bail_id = b.id and e.date_echeance <= current_date and e.reste_cents > 100),
    'echeances', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'periode_debut', e.periode_debut, 'periode_fin', e.periode_fin, 'date_echeance', e.date_echeance,
                    'loyer_cents', e.loyer_cents, 'charges_cents', e.charges_cents, 'total_cents', e.total_cents, 'paye_cents', e.paye_cents,
                    'reste_cents', e.reste_cents, 'statut', e.statut, 'en_retard', e.en_retard, 'nature', e.nature) order by e.periode_debut desc), '[]'::jsonb)
                    from public.echeances_etat e where e.bail_id = b.id));
end $$;

-- Envois automatiques ---------------------------------------------------------------------------------
create table public.reglages_envois (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  avis_echeance   boolean not null default false,
  avis_jours      integer not null default 5 check (avis_jours between 1 and 15),
  quittance_auto  boolean not null default false,
  actif_depuis    date,
  updated_by      uuid default auth.uid(),
  updated_at      timestamptz not null default now()
);
create trigger reglages_envois_journal after insert or update on public.reglages_envois for each row execute function private.journaliser();

create function public.regler_envois(p_org uuid, p_avis boolean, p_jours integer, p_quittance boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare v_avant public.reglages_envois;
begin
  if not private.peut_gerer(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if coalesce(p_avis, false) or coalesce(p_quittance, false) then perform private.exiger_fonctionnalite(p_org, 'envois_automatiques'); end if;
  if p_jours is null or p_jours not between 1 and 15 then raise exception 'L''avis d''échéance part entre 1 et 15 jours avant la date.' using errcode = 'GF120'; end if;
  select * into v_avant from public.reglages_envois where organisation_id = p_org;
  insert into public.reglages_envois (organisation_id, avis_echeance, avis_jours, quittance_auto, actif_depuis)
  values (p_org, coalesce(p_avis, false), p_jours, coalesce(p_quittance, false), case when coalesce(p_avis, false) or coalesce(p_quittance, false) then current_date end)
  on conflict (organisation_id) do update set avis_echeance = excluded.avis_echeance, avis_jours = excluded.avis_jours, quittance_auto = excluded.quittance_auto,
     -- La date d'activation est celle de la première activation : réactiver plus tard ne renvoie pas ce qui a déjà été traité.
     actif_depuis = case when excluded.avis_echeance or excluded.quittance_auto then coalesce(public.reglages_envois.actif_depuis, current_date) else public.reglages_envois.actif_depuis end,
     updated_by = (select auth.uid()), updated_at = now();
end $$;

alter table public.envois_emails drop constraint envois_emails_nature_check;
alter table public.envois_emails add constraint envois_emails_nature_check check (nature in ('quittance', 'relance', 'avis', 'espace'));

create or replace function public.tracer_envoi(p_bail uuid, p_nature text, p_reference uuid, p_destinataire text, p_objet text, p_reussi boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_id uuid;
begin
  select organisation_id into v_org from public.baux where id = p_bail;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if p_nature not in ('quittance', 'relance', 'avis', 'espace')
     or p_nature in ('quittance', 'avis') and not exists (select 1 from public.echeances where id = p_reference and bail_id = p_bail)
     or p_nature = 'relance' and not exists (select 1 from public.relances where id = p_reference and bail_id = p_bail)
     or p_nature = 'espace' and p_reference <> p_bail then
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

-- Ce que le serveur doit envoyer cette nuit (clé de service seulement). Un envoi réussi ne revient jamais ; un échec est
-- retenté, trois fois au plus.
create function public.envois_auto_a_faire() returns table (nature text, bail_id uuid, organisation_id uuid, echeance_id uuid)
language sql stable security definer set search_path = '' as $$
  with base as (
    select e.id as echeance_id, e.bail_id, e.organisation_id, e.date_echeance, e.periode_debut, e.statut, e.reste_cents, s.avis_echeance, s.avis_jours, s.quittance_auto, s.actif_depuis
      from public.echeances_etat e
      join public.reglages_envois s on s.organisation_id = e.organisation_id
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

alter table public.coordonnees_paiement enable row level security;
alter table public.reglages_envois enable row level security;
revoke all on public.coordonnees_paiement, public.coordonnees_paiement_visibles, public.reglages_envois from anon, authenticated;
grant select on public.coordonnees_paiement_visibles, public.reglages_envois to authenticated;
grant all on public.coordonnees_paiement, public.reglages_envois to service_role;
create policy reglages_envois_lecture on public.reglages_envois for select to authenticated using (private.peut_lire(organisation_id));
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function public.espace_locataire(text) to anon;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;
revoke execute on function public.relances_auto_a_faire(), public.enregistrer_relance_auto(uuid) from authenticated;
revoke execute on function public.connexions_a_synchroniser(uuid), public.noter_synchro(uuid, text, boolean), public.importer_operations_banque(uuid, jsonb) from authenticated;
revoke execute on function public.envois_auto_a_faire() from authenticated;
