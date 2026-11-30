-- =============================================================================
-- Corrections de la campagne de tests (lot A) : versement mensuel de l'aide, montants à la française dans les messages.
-- -----------------------------------------------------------------------------
-- * Un versement de la CAF ou de la MSA ne devient l'aide prévue du mois suivant QUE s'il est marqué « versement mensuel de l'aide ».
--   Un versement de rattrapage (solde d'un reliquat) se décoche : il règle le loyer, sans changer la prévision. Valeur par défaut, quand
--   l'appelant ne dit rien : oui pour un payeur CAF (ou MSA), non pour tout autre payeur — le comportement d'origine reste donc inchangé
--   pour les rapprochements et les prélèvements, qui appellent la fonction avec six arguments.
-- * Les messages d'erreur qui citent un montant l'écrivent à la française (« 1 200,00 € »), quelle que soit la langue de la base.
-- Aucune donnée n'est réécrite. Codes inchangés : GF020, GF022.
-- =============================================================================

-- Montant en centimes -> « 1 200,00 € » ; indépendant de la langue de la base (aucun séparateur issu de lc_numeric).
create function private.euros_fr(p_cents bigint) returns text
language sql immutable set search_path = '' as $$
  select case when p_cents < 0 then '−' else '' end
      || regexp_replace(to_char(abs(p_cents) / 100, 'FM999999999990'), '(\d)(?=(\d{3})+$)', '\1 ', 'g')
      || ',' || lpad((abs(p_cents) % 100)::text, 2, '0') || ' €'
$$;

-- Dépôt de garantie trop élevé : même contrôle qu'avant, montant à la française.
create or replace function private.verifier_bail() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_plafond integer;
begin
  if not exists (select 1 from public.lots where id = new.lot_id and organisation_id = new.organisation_id) then
    raise exception 'Ce logement n''appartient pas à ce compte.' using errcode = 'GF021';
  end if;
  -- Plafond du dépôt de garantie : baux d'habitation seulement.
  v_plafond := case new.type when 'vide' then new.loyer_cents when 'meuble' then 2 * new.loyer_cents
                             when 'etudiant' then 2 * new.loyer_cents when 'mobilite' then 0 end;
  if new.type = 'mobilite' and new.depot_garantie_cents > 0 then
    raise exception 'Un bail mobilité n''autorise aucun dépôt de garantie.' using errcode = 'GF020';
  end if;
  if v_plafond is not null and new.depot_garantie_cents > v_plafond then
    raise exception 'Dépôt de garantie trop élevé : il ne peut pas dépasser % mois de loyer hors charges (%) pour ce type de bail.',
      case when new.type = 'vide' then 1 else 2 end, private.euros_fr(v_plafond) using errcode = 'GF020';
  end if;
  return new;
end $$;

-- Versement mensuel de l'aide ---------------------------------------------------------------
alter table public.paiements add column aide_mensuelle boolean not null default false;

-- Même fonction qu'avant, avec un septième argument facultatif. L'ancienne signature disparaît : les appels à six arguments (rapprochement,
-- prélèvements) continuent de passer, puisque le septième a une valeur par défaut.
drop function public.enregistrer_paiement(uuid, integer, date, public.paiement_mode, public.paiement_payeur, text);
create function public.enregistrer_paiement(p_bail uuid, p_montant_cents integer, p_date date,
  p_mode public.paiement_mode, p_payeur public.paiement_payeur, p_note text, p_aide_mensuelle boolean default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b public.baux; v_id uuid; v_payeur public.paiement_payeur := coalesce(p_payeur, 'locataire');
begin
  select * into b from public.baux where id = p_bail;
  if b.id is null or not private.peut_gerer(b.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if coalesce(p_montant_cents, 0) <= 0 then
    raise exception 'Le montant du paiement doit être supérieur à zéro.' using errcode = 'GF022';
  end if;
  if p_date > current_date then
    raise exception 'Un paiement ne peut pas être daté dans le futur.' using errcode = 'GF022';
  end if;
  insert into public.paiements (organisation_id, bail_id, date_paiement, montant_cents, mode, payeur, note, aide_mensuelle, created_by)
  values (b.organisation_id, b.id, p_date, p_montant_cents, coalesce(p_mode, 'virement'), v_payeur,
          nullif(trim(p_note), ''), v_payeur::text in ('caf', 'msa') and coalesce(p_aide_mensuelle, true), (select auth.uid()))
  returning id into v_id;
  if not b.est_demo then
    update public.paiements set ecriture_id = private.passer_ecriture(b.organisation_id, 'BQ', p_date, 'Paiement de loyer',
      jsonb_build_array(jsonb_build_object('compte', case when private.mandat_du_bail(b.id) is not null then '5121' else '512' end, 'debit', p_montant_cents),
                        jsonb_build_object('compte', '411', 'credit', p_montant_cents, 'tiers_type', 'locataire', 'tiers_id', b.id)),
      'paiement', v_id) where id = v_id;
  end if;
  return v_id;
end $$;
revoke execute on function public.enregistrer_paiement(uuid, integer, date, public.paiement_mode, public.paiement_payeur, text, boolean) from public, anon;
grant execute on function public.enregistrer_paiement(uuid, integer, date, public.paiement_mode, public.paiement_payeur, text, boolean) to authenticated, service_role;

-- Seul un versement marqué « mensuel » met l'aide prévue à jour (le dernier montant connu sert de prévision).
create or replace function private.retenir_aide() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.baux
     set aide_cents = new.montant_cents, aide_maj_le = new.date_paiement,
         aide_organisme = case when new.payeur::text = 'msa' then 'msa' else coalesce(aide_organisme, 'caf') end
   where id = new.bail_id and (aide_maj_le is null or new.date_paiement >= aide_maj_le);
  return null;
end $$;
drop trigger paiements_retenir_aide on public.paiements;
create trigger paiements_retenir_aide after insert on public.paiements
  for each row when (new.aide_mensuelle and new.objet = 'loyer') execute function private.retenir_aide();

-- Dépôt de garantie : même fonction, montant à la française dans le message de dépassement.
create or replace function public.enregistrer_depot_garantie(p_bail uuid, p_montant_cents integer, p_date date, p_mode public.paiement_mode) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  b public.baux; v_id uuid;
begin
  select * into b from public.baux where id = p_bail;
  if b.id is null or not private.peut_gerer(b.organisation_id) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if coalesce(p_montant_cents, 0) <= 0 or p_date > current_date then
    raise exception 'Le montant doit être supérieur à zéro et la date ne peut pas être dans le futur.' using errcode = 'GF022';
  end if;
  if p_montant_cents + coalesce((select sum(montant_cents) from public.paiements where bail_id = p_bail and objet = 'depot_garantie' and annule_le is null), 0)
     > b.depot_garantie_cents then
    raise exception 'Ce versement dépasse le dépôt de garantie prévu au bail (%).', private.euros_fr(b.depot_garantie_cents)
      using errcode = 'GF022';
  end if;
  insert into public.paiements (organisation_id, bail_id, date_paiement, montant_cents, mode, payeur, note, objet, created_by)
  values (b.organisation_id, b.id, p_date, p_montant_cents, coalesce(p_mode, 'virement'), 'locataire', 'Dépôt de garantie', 'depot_garantie', (select auth.uid()))
  returning id into v_id;
  if not b.est_demo then
    update public.paiements set ecriture_id = private.passer_ecriture(b.organisation_id, 'BQ', p_date, 'Dépôt de garantie reçu',
      jsonb_build_array(jsonb_build_object('compte', case when private.mandat_du_bail(b.id) is not null then '5121' else '512' end, 'debit', p_montant_cents),
                        jsonb_build_object('compte', '165', 'credit', p_montant_cents, 'tiers_type', 'locataire', 'tiers_id', b.id)),
      'depot_garantie', v_id) where id = v_id;
  end if;
  return v_id;
end $$;
