-- =============================================================================
-- Lot 6 — départ du locataire et espace locataire en ligne.
-- -----------------------------------------------------------------------------
-- Départ (règles lues sur Service-Public.fr, fiche F31269 vérifiée le 9 juin 2026) :
--   le dépôt de garantie se rend dans un délai d'un mois à compter de la remise
--   des clés si l'état des lieux de sortie est conforme à celui d'entrée, de
--   deux mois sinon ; rendu en retard, il est majoré de 10 % du loyer mensuel
--   hors charges par mois de retard commencé ; le bailleur peut retenir les
--   sommes restant dues et le coût des dégradations.
-- Décompte : dépôt reçu + loyers payés d'avance − impayés − retenues (+ majoration).
-- Espace locataire : accès par un lien secret dont seule l'empreinte est gardée.
-- Codes : GF080 départ, GF081 espace locataire.
-- =============================================================================

alter table public.paiements drop constraint paiements_origine_check;
alter table public.paiements add constraint paiements_origine_check check (origine in ('encaissement', 'regularisation', 'depot'));
alter table public.echeances drop constraint echeances_nature_check;
alter table public.echeances add constraint echeances_nature_check check (nature in ('loyer', 'regularisation', 'remboursement'));

create table public.departs (
  id                uuid primary key default gen_random_uuid(),
  organisation_id   uuid not null references public.organisations (id) on delete cascade,
  bail_id           uuid not null unique references public.baux (id) on delete cascade,
  date_sortie       date not null,              -- remise des clés
  edl_conforme      boolean not null,
  date_limite       date not null,              -- date limite de restitution du dépôt
  retenues          jsonb not null default '[]',
  statut            text not null default 'ouvert' check (statut in ('ouvert', 'cloture')),
  decompte          jsonb,                      -- figé à la clôture
  restitution_cents integer,
  restitue_le       date,
  created_by        uuid default auth.uid(),
  created_at        timestamptz not null default now()
);
create trigger departs_journal after insert or update or delete on public.departs for each row execute function private.journaliser();

create function public.ouvrir_depart(p_bail uuid, p_date_sortie date, p_edl_conforme boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare b public.baux; v_id uuid;
begin
  select * into b from public.baux where id = p_bail;
  if b.id is null or not private.peut_gerer(b.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if exists (select 1 from public.departs where bail_id = p_bail) then
    raise exception 'Le départ de ce locataire est déjà ouvert.' using errcode = 'GF080';
  end if;
  if p_date_sortie is null or p_edl_conforme is null then
    raise exception 'Indiquez la date de remise des clés et le résultat de l''état des lieux de sortie.' using errcode = 'GF080';
  end if;
  perform public.terminer_bail(p_bail, p_date_sortie);
  insert into public.departs (organisation_id, bail_id, date_sortie, edl_conforme, date_limite, created_by)
  values (b.organisation_id, p_bail, p_date_sortie, p_edl_conforme,
          (p_date_sortie + case when p_edl_conforme then interval '1 month' else interval '2 months' end)::date, (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

create function public.enregistrer_retenues(p_depart uuid, p_retenues jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.departs; r jsonb;
begin
  select * into d from public.departs where id = p_depart for update;
  if d.id is null or not private.peut_gerer(d.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if d.statut <> 'ouvert' then raise exception 'Ce départ est clôturé : son décompte ne se modifie plus.' using errcode = 'GF080'; end if;
  for r in select * from jsonb_array_elements(coalesce(p_retenues, '[]'::jsonb)) loop
    if length(trim(coalesce(r ->> 'libelle', ''))) = 0 or coalesce((r ->> 'montant_cents')::integer, 0) <= 0 then
      raise exception 'Chaque retenue a un libellé et un montant supérieur à zéro.' using errcode = 'GF080';
    end if;
  end loop;
  update public.departs set retenues = coalesce(p_retenues, '[]'::jsonb) where id = p_depart;
end $$;

-- Le décompte à une date de restitution donnée.
create function private.calculer_decompte(p_depart uuid, p_date date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d public.departs; b public.baux; v_depot bigint; v_solde bigint; v_impayes bigint; v_avance bigint; v_retenues bigint;
  v_mois integer := 0; v_majoration bigint := 0; v_net bigint; a interval;
begin
  select * into d from public.departs where id = p_depart;
  select * into b from public.baux where id = d.bail_id;
  select coalesce(sum(montant_cents), 0) into v_depot from public.paiements where bail_id = b.id and objet = 'depot_garantie' and annule_le is null;
  select solde_cents into v_solde from public.baux_soldes where bail_id = b.id;
  v_impayes := greatest(v_solde, 0); v_avance := greatest(-v_solde, 0);
  select coalesce(sum((x ->> 'montant_cents')::integer), 0) into v_retenues from jsonb_array_elements(d.retenues) x;
  -- Majoration de retard : 10 % du loyer mensuel hors charges par mois commencé après la date limite.
  if p_date > d.date_limite and v_depot > 0 then
    a := age(p_date, d.date_limite);
    v_mois := (extract(year from a) * 12 + extract(month from a))::integer + case when extract(day from a) > 0 then 1 else 0 end;
    v_majoration := v_mois * round(b.loyer_cents * 0.10);
  end if;
  v_net := v_depot + v_avance - v_impayes - v_retenues + v_majoration;
  return jsonb_build_object('depot_cents', v_depot, 'avance_cents', v_avance, 'impayes_cents', v_impayes, 'retenues_cents', v_retenues,
    'retenues', d.retenues, 'mois_retard', v_mois, 'majoration_cents', v_majoration,
    'restitution_cents', greatest(v_net, 0), 'reste_du_cents', greatest(-v_net, 0),
    'date_sortie', d.date_sortie, 'date_limite', d.date_limite, 'edl_conforme', d.edl_conforme, 'date_restitution', p_date);
end $$;

create function public.simuler_decompte(p_depart uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d public.departs;
begin
  select * into d from public.departs where id = p_depart;
  if d.id is null or not private.peut_lire(d.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  return case when d.statut = 'cloture' then d.decompte else private.calculer_decompte(p_depart, current_date) end;
end $$;

create function public.cloturer_depart(p_depart uuid, p_date date) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.departs; b public.baux; k jsonb; v_mandat uuid; v_banque text; v_depot bigint; v_compense bigint; v_retenu bigint; v_rendu_depot bigint; v_lignes jsonb;
begin
  select * into d from public.departs where id = p_depart for update;
  if d.id is null or not private.peut_gerer(d.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if d.statut <> 'ouvert' then raise exception 'Ce départ est déjà clôturé.' using errcode = 'GF080'; end if;
  if p_date is null or p_date > current_date then raise exception 'La restitution ne peut pas être datée dans le futur.' using errcode = 'GF080'; end if;
  select * into b from public.baux where id = d.bail_id;
  k := private.calculer_decompte(p_depart, p_date);
  v_mandat := private.mandat_du_bail(b.id);
  v_banque := case when v_mandat is not null then '5121' else '512' end;
  v_depot := (k ->> 'depot_cents')::bigint;
  -- Le dépôt paie d'abord les impayés, puis les dégradations ; le reste est rendu.
  v_compense := least(v_depot, (k ->> 'impayes_cents')::bigint);
  v_retenu := least(v_depot - v_compense, (k ->> 'retenues_cents')::bigint);
  v_rendu_depot := v_depot - v_compense - v_retenu;

  if v_compense > 0 then
    insert into public.paiements (organisation_id, bail_id, date_paiement, montant_cents, mode, payeur, note, origine, created_by, ecriture_id)
    values (b.organisation_id, b.id, p_date, v_compense, 'autre', 'locataire', 'Retenue sur le dépôt de garantie', 'depot', (select auth.uid()),
      private.passer_ecriture(b.organisation_id, 'OD', p_date, 'Dépôt de garantie retenu pour impayés', jsonb_build_array(
        jsonb_build_object('compte', '165', 'debit', v_compense, 'tiers_type', 'locataire', 'tiers_id', b.id),
        jsonb_build_object('compte', '411', 'credit', v_compense, 'tiers_type', 'locataire', 'tiers_id', b.id)), 'depart', d.id));
  end if;
  if v_retenu > 0 then
    perform private.passer_ecriture(b.organisation_id, 'OD', p_date, 'Dépôt de garantie retenu pour dégradations', jsonb_build_array(
      jsonb_build_object('compte', '165', 'debit', v_retenu, 'tiers_type', 'locataire', 'tiers_id', b.id))
      || case when v_mandat is not null then jsonb_build_array(jsonb_build_object('compte', '404', 'credit', v_retenu, 'tiers_type', 'proprietaire', 'tiers_id', v_mandat))
              else jsonb_build_array(jsonb_build_object('compte', '758', 'credit', v_retenu)) end, 'depart', d.id);
  end if;
  -- Loyers payés d'avance : une échéance de remboursement solde le compte du locataire.
  if (k ->> 'avance_cents')::bigint > 0 then
    insert into public.echeances (organisation_id, bail_id, periode_debut, periode_fin, date_echeance, loyer_cents, charges_cents, nature)
    values (b.organisation_id, b.id, p_date, p_date, p_date, 0, (k ->> 'avance_cents')::integer, 'remboursement');
  end if;
  if (k ->> 'restitution_cents')::bigint > 0 then
    v_lignes := jsonb_build_array(
      jsonb_build_object('compte', '165', 'debit', v_rendu_depot, 'tiers_type', 'locataire', 'tiers_id', b.id),
      jsonb_build_object('compte', '411', 'debit', (k ->> 'avance_cents')::bigint, 'tiers_type', 'locataire', 'tiers_id', b.id),
      jsonb_build_object('compte', v_banque, 'credit', (k ->> 'restitution_cents')::bigint));
    if (k ->> 'majoration_cents')::bigint > 0 then
      insert into public.comptes (organisation_id, numero, libelle, nature, est_systeme)
      values (b.organisation_id, '671', 'Charges non déductibles', 'charge', true) on conflict (organisation_id, numero) do nothing;
      v_lignes := v_lignes || case when v_mandat is not null
        then jsonb_build_array(jsonb_build_object('compte', '404', 'debit', (k ->> 'majoration_cents')::bigint, 'tiers_type', 'proprietaire', 'tiers_id', v_mandat))
        else jsonb_build_array(jsonb_build_object('compte', '671', 'debit', (k ->> 'majoration_cents')::bigint)) end;
    end if;
    perform private.passer_ecriture(b.organisation_id, 'BQ', p_date, 'Restitution du dépôt de garantie', v_lignes, 'depart', d.id);
  end if;
  update public.departs set statut = 'cloture', decompte = k, restitution_cents = (k ->> 'restitution_cents')::integer, restitue_le = p_date where id = p_depart;
end $$;

-- Espace locataire ---------------------------------------------------------------------------
create table public.acces_locataires (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  bail_id         uuid not null references public.baux (id) on delete cascade,
  jeton_empreinte text not null unique,      -- SHA-256 du lien : le lien lui-même n'est jamais gardé
  revoque_le      timestamptz,
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);
create view public.acces_locataires_visibles with (security_invoker = false) as
  select id, organisation_id, bail_id, created_at from public.acces_locataires where revoque_le is null and private.peut_lire(organisation_id);

create function private.empreinte(p_jeton text) returns text
language sql immutable set search_path = '' as $$ select encode(sha256(convert_to(coalesce(p_jeton, ''), 'UTF8')), 'hex') $$;

-- Crée le lien d'accès et le rend une seule fois. Un nouveau lien remplace le précédent.
create function public.creer_acces_locataire(p_bail uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_jeton text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  select organisation_id into v_org from public.baux where id = p_bail;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  perform private.exiger_fonctionnalite(v_org, 'espace_locataire');
  update public.acces_locataires set revoque_le = now() where bail_id = p_bail and revoque_le is null;
  insert into public.acces_locataires (organisation_id, bail_id, jeton_empreinte, created_by) values (v_org, p_bail, private.empreinte(v_jeton), (select auth.uid()));
  return v_jeton;
end $$;

create function public.revoquer_acces_locataire(p_bail uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.baux where id = p_bail;
  if v_org is null or not private.peut_gerer(v_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  update public.acces_locataires set revoque_le = now() where bail_id = p_bail and revoque_le is null;
end $$;

-- Ce que le locataire voit avec son lien : son bail, son solde, ses échéances. Rien d'autre.
create function public.espace_locataire(p_jeton text) returns jsonb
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
    'locataire', (select string_agg(trim(lo.prenom || ' ' || lo.nom), ' et ') from public.bail_parties bp join public.locataires lo on lo.id = bp.locataire_id where bp.bail_id = b.id),
    'logement', (select jsonb_build_object('designation', l.designation, 'adresse', l.adresse, 'code_postal', l.code_postal, 'ville', l.ville) from public.lots l where l.id = b.lot_id),
    'loyer_cents', b.loyer_cents, 'charges_cents', b.charges_cents, 'mode_charges', b.mode_charges, 'date_debut', b.date_debut, 'date_fin', b.date_fin,
    'solde_cents', (select greatest(coalesce(sum(e.reste_cents), 0), 0) from public.echeances_etat e where e.bail_id = b.id and e.date_echeance <= current_date and e.reste_cents > 100),
    'echeances', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'periode_debut', e.periode_debut, 'periode_fin', e.periode_fin, 'date_echeance', e.date_echeance,
                    'loyer_cents', e.loyer_cents, 'charges_cents', e.charges_cents, 'total_cents', e.total_cents, 'paye_cents', e.paye_cents,
                    'reste_cents', e.reste_cents, 'statut', e.statut, 'en_retard', e.en_retard, 'nature', e.nature) order by e.periode_debut desc), '[]'::jsonb)
                    from public.echeances_etat e where e.bail_id = b.id));
end $$;

alter table public.departs          enable row level security;
alter table public.acces_locataires enable row level security;
revoke all on public.departs, public.acces_locataires, public.acces_locataires_visibles from anon, authenticated;
grant select on public.departs, public.acces_locataires_visibles to authenticated;
grant all on public.departs, public.acces_locataires to service_role;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;
-- Seule fonction ouverte sans connexion : elle ne rend rien sans un lien valide.
grant execute on function public.espace_locataire(text) to anon;
create policy departs_lecture on public.departs for select to authenticated using (private.peut_lire(organisation_id));
