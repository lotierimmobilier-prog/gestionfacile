-- =============================================================================
-- Rapprochement bancaire : « Payé par » (locataire, CAF, MSA, autre) et versement mensuel de l'aide.
-- -----------------------------------------------------------------------------
-- * Un virement de la CAF ou de la MSA rapproché d'une location s'enregistre avec le bon payeur : « caf » pour la CAF comme pour la MSA
--   (le type de payeur de la base n'a que locataire / caf / autre ; l'organisme exact se lit dans l'aide de la location et dans la note du paiement).
-- * L'aide prévue de la location n'est mise à jour que s'il s'agit d'un VERSEMENT MENSUEL de l'aide (p_mensuel, vrai par défaut pour la CAF et la MSA).
--   Un versement de rattrapage (reliquat d'un mois) se rapproche en décochant la case : le paiement est enregistré, l'aide prévue ne bouge pas.
--   Une aide supérieure à 3 000 € (borne de regler_aide_logement) ou plus ancienne que la dernière mise à jour ne devient jamais la prévision.
-- * La fonction regler_aide_logement et le déclencheur retenir_aide ne sont pas modifiés : l'effet éventuel du déclencheur est annulé ici,
--   puis la décision est prise explicitement. Les contrôles de doublon sont ceux de la version précédente. Code : GF100.
-- =============================================================================

drop function public.rapprocher_ligne(uuid, uuid, boolean);
create function public.rapprocher_ligne(p_ligne uuid, p_bail uuid, p_forcer boolean default false,
                                        p_payeur text default 'locataire', p_mensuel boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  l public.releves_lignes; b public.baux; v_paiement uuid; s public.paiements; v_autre boolean;
  v_payeur text := coalesce(lower(btrim(p_payeur)), 'locataire'); v_organisme text; v_date date; v_etiquette text := '';
begin
  select * into l from public.releves_lignes where id = p_ligne for update;
  if l.id is null or not private.peut_gerer(l.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if l.statut <> 'a_traiter' then raise exception 'Cette entrée est déjà traitée.' using errcode = 'GF100'; end if;
  select * into b from public.baux where id = p_bail;
  if b.id is null or b.organisation_id <> l.organisation_id then raise exception 'Cette location n''existe pas dans votre compte.' using errcode = 'GF100'; end if;
  if v_payeur not in ('locataire', 'caf', 'msa', 'autre') then
    raise exception 'Indiquez qui a payé : le locataire, la CAF, la MSA ou un autre payeur.' using errcode = 'GF100';
  end if;
  if not coalesce(p_forcer, false) then
    s := private.paiement_semblable(p_bail, l.montant_cents, l.date_operation);
    if s.id is not null then
      raise exception 'Doublon probable : un paiement de % a déjà été saisi le % pour cette location, sans relevé. S''il s''agit du même virement, ignorez cette entrée du relevé ; sinon, cochez « C''est un autre paiement » et rapprochez-la.',
        replace(to_char(s.montant_cents / 100.0, 'FM9999990.00'), '.', ',') || ' €', to_char(s.date_paiement, 'DD/MM/YYYY') using errcode = 'GF100';
    end if;
    -- Même somme, même location, à trois jours près, déjà rapprochée depuis un AUTRE relevé : le même virement lu deux fois.
    select exists (select 1 from public.releves_lignes r where r.id <> l.id and r.releve_id <> l.releve_id and r.statut = 'rapproche' and r.bail_id = p_bail
                     and r.montant_cents = l.montant_cents and abs(r.date_operation - l.date_operation) <= 3) into v_autre;
    if v_autre then
      raise exception 'Doublon probable : une entrée de même somme et de même date est déjà rapprochée pour cette location, depuis un autre relevé. S''il s''agit du même virement, ignorez cette entrée ; sinon, cochez « C''est un autre paiement » et rapprochez-la.' using errcode = 'GF100';
    end if;
  end if;

  v_date := least(l.date_operation, current_date);
  v_organisme := case when v_payeur in ('caf', 'msa') then v_payeur end;
  if v_organisme is not null then v_etiquette := ' (' || upper(v_organisme) || ')'; end if;
  v_paiement := public.enregistrer_paiement(p_bail, l.montant_cents, v_date, 'virement',
                                            (case when v_payeur = 'msa' then 'caf' else v_payeur end)::public.paiement_payeur,
                                            'Relevé bancaire' || v_etiquette || ' : ' || left(l.libelle, 120));
  if v_organisme is not null then
    -- Le déclencheur retenir_aide a pu faire de ce versement la prévision : on revient à l'état d'avant, puis on décide ici.
    update public.baux set aide_cents = b.aide_cents, aide_organisme = b.aide_organisme, aide_maj_le = b.aide_maj_le where id = p_bail;
    if coalesce(p_mensuel, true) and l.montant_cents <= 300000 and (b.aide_maj_le is null or v_date >= b.aide_maj_le) then
      perform public.regler_aide_logement(p_bail, v_organisme, l.montant_cents);
      -- Comme le déclencheur pour un paiement ordinaire : la date retenue est celle du versement, pas celle d'aujourd'hui.
      update public.baux set aide_maj_le = v_date where id = p_bail;
    end if;
  end if;
  update public.releves_lignes set statut = 'rapproche', bail_id = p_bail, paiement_id = v_paiement, traite_par = (select auth.uid()), traite_le = now() where id = p_ligne;
  return v_paiement;
end $$;

revoke execute on function public.rapprocher_ligne(uuid, uuid, boolean, text, boolean) from public, anon;
grant execute on function public.rapprocher_ligne(uuid, uuid, boolean, text, boolean) to authenticated, service_role;
