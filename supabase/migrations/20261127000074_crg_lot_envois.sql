-- =============================================================================
-- Comptes rendus de gestion (lot D) : génération en lot pour une période, suivi de l'envoi aux propriétaires.
-- -----------------------------------------------------------------------------
-- Migration ADDITIVE (aucune donnée existante n'est touchée).
--   * apercu_crg_lot  : les mandats concernés par une période et ce qu'il adviendrait de chacun (à générer, déjà généré, sans mouvement).
--   * generer_crg_lot : génère d'un coup les CRG des mandats concernés. Chaque mandat passe par valider_crg, dans sa propre sous-transaction :
--                       un échec n'annule pas les autres, il est signalé. Un mandat qui a déjà un CRG validé couvrant tout ou partie de la période
--                       est IGNORÉ et signalé (jamais de doublon : simuler_crg refuse déjà tout chevauchement, sous le verrou du mandat).
--                       Un mandat sans aucun mouvement sur la période n'est pas généré, sauf demande (p_inclure_vides).
--   * crg_envois      : une ligne par tentative d'envoi au propriétaire (envoyé, échec, sans adresse). La trace ne se modifie ni ne se supprime ;
--                       le CRG lui-même n'est jamais touché par l'envoi. Un CRG « à envoyer » est un CRG validé sans envoi réussi.
--   * crg_envoi_etat  : la vue qui donne cet état.
-- L'envoi de l'e-mail se fait côté serveur (SMTP). S'il n'est pas configuré, rien n'est tracé comme envoyé : les CRG restent « à envoyer ».
-- Le « dépôt dans l'espace » : un CRG validé figure dans l'espace en ligne du propriétaire dès qu'un lien est actif (espace_proprietaire, migration 36) ;
-- la trace dit si le lien était actif au moment de l'envoi. Codes : GF362 (période), GF363 (envoi).
-- =============================================================================

create table public.crg_envois (
  id              uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  crg_id          uuid not null references public.crg (id) on delete restrict,
  destinataire    text check (destinataire is null or (destinataire ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and length(destinataire) <= 254)),
  statut          text not null check (statut in ('envoye', 'echec', 'sans_adresse')),
  depose_espace   boolean not null default false,   -- le propriétaire avait un lien actif : le CRG est dans son espace
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);
create index crg_envois_crg_idx on public.crg_envois (crg_id, created_at desc);
create index crg_envois_organisation_idx on public.crg_envois (organisation_id);
create trigger crg_envois_journal after insert on public.crg_envois for each row execute function private.journaliser();

create view public.crg_envoi_etat with (security_invoker = true) as
  select c.id as crg_id, c.organisation_id,
         case when exists (select 1 from public.crg_envois x where x.crg_id = c.id and x.statut = 'envoye') then 'envoye'
              else coalesce((select x.statut from public.crg_envois x where x.crg_id = c.id order by x.created_at desc, x.id limit 1), 'a_envoyer') end as statut_envoi,
         (select max(x.created_at) from public.crg_envois x where x.crg_id = c.id and x.statut = 'envoye') as envoye_le,
         (select x.destinataire from public.crg_envois x where x.crg_id = c.id and x.statut = 'envoye' order by x.created_at desc limit 1) as envoye_a
    from public.crg c;

-- Trace d'un envoi (appelée par le serveur après la tentative). Le droit se vérifie ici.
create function public.tracer_envoi_crg(p_crg uuid, p_destinataire text, p_statut text, p_depose_espace boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare c public.crg; v_id uuid; v_a text := nullif(lower(btrim(p_destinataire)), '');
begin
  select * into c from public.crg where id = p_crg;
  if c.id is null or not (private.peut_gerer(c.organisation_id) or private.peut_comptabiliser(c.organisation_id)) then
    raise exception 'Action non autorisée.' using errcode = '42501';
  end if;
  if c.statut <> 'valide' then raise exception 'Ce compte rendu est annulé : il ne s''envoie pas.' using errcode = 'GF363'; end if;
  if p_statut not in ('envoye', 'echec', 'sans_adresse') then
    raise exception 'Cet état d''envoi n''existe pas.' using errcode = 'GF363';
  end if;
  if p_statut <> 'sans_adresse' and (v_a is null or v_a !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then
    raise exception 'L''adresse e-mail du propriétaire n''est pas valable.' using errcode = 'GF363';
  end if;
  insert into public.crg_envois (organisation_id, crg_id, destinataire, statut, depose_espace, created_by)
  values (c.organisation_id, c.id, case when p_statut = 'sans_adresse' then null else v_a end, p_statut, coalesce(p_depose_espace, false), (select auth.uid()))
  returning id into v_id;
  return v_id;
end $$;

-- Aperçu : les mandats concernés par la période (en vigueur à un moment de la période) et l'issue prévue pour chacun.
create function public.apercu_crg_lot(p_org uuid, p_debut date, p_fin date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  m record; v_ligne jsonb; v_liste jsonb := '[]'::jsonb; s jsonb; v_crg public.crg; v_mouvement boolean;
begin
  if not private.peut_lire(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  perform private.exiger_fonctionnalite(p_org, 'crg');
  if p_debut is null or p_fin is null or p_fin < p_debut then
    raise exception 'La période du compte rendu n''est pas valable.' using errcode = 'GF362';
  end if;
  for m in
    select md.id, md.numero, md.base_honoraires, trim(coalesce(pr.civilite, '') || ' ' || pr.prenom || ' ' || pr.nom) as proprietaire, pr.email
      from public.mandats md join public.proprietaires pr on pr.id = md.proprietaire_id
     where md.organisation_id = p_org and md.date_debut <= p_fin and (md.date_fin is null or md.date_fin >= p_debut)
     order by md.numero
  loop
    v_ligne := jsonb_build_object('mandat_id', m.id, 'numero', m.numero, 'proprietaire', m.proprietaire, 'email', m.email, 'base_honoraires', m.base_honoraires);
    select * into v_crg from public.crg c where c.mandat_id = m.id and c.statut = 'valide'
       and daterange(c.periode_debut, c.periode_fin, '[]') && daterange(p_debut, p_fin, '[]') order by c.numero limit 1;
    if v_crg.id is not null then
      v_ligne := v_ligne || jsonb_build_object('statut', 'deja', 'crg_id', v_crg.id, 'crg_numero', v_crg.numero);
    else
      s := public.simuler_crg(m.id, p_debut, p_fin);
      v_mouvement := jsonb_array_length(s -> 'encaissements') > 0 or jsonb_array_length(s -> 'depenses') > 0
                     or (s ->> 'depots_garantie_cents')::bigint > 0 or (s ->> 'gli_cents')::bigint > 0;
      v_ligne := v_ligne || jsonb_build_object('statut', case when v_mouvement then 'a_generer' else 'sans_mouvement' end,
        'encaisse_cents', (s ->> 'encaisse_cents')::bigint, 'honoraires_ht_cents', (s ->> 'honoraires_ht_cents')::bigint, 'tva_cents', (s ->> 'tva_cents')::bigint,
        'depenses_cents', (s ->> 'depenses_cents')::bigint, 'net_cents', (s ->> 'net_cents')::bigint, 'nb_encaissements', jsonb_array_length(s -> 'encaissements'));
    end if;
    v_liste := v_liste || jsonb_build_array(v_ligne);
  end loop;
  return jsonb_build_object('periode_debut', p_debut, 'periode_fin', p_fin, 'mandats', v_liste);
end $$;

-- Génération en lot. Rend { generes: [...], deja: [...], sans_mouvement: [...], echecs: [...] }.
create function public.generer_crg_lot(p_org uuid, p_debut date, p_fin date, p_inclure_vides boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_apercu jsonb; x jsonb; v_id uuid; v_numero integer;
  v_generes jsonb := '[]'::jsonb; v_deja jsonb := '[]'::jsonb; v_vides jsonb := '[]'::jsonb; v_echecs jsonb := '[]'::jsonb;
begin
  if not private.peut_comptabiliser(p_org) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  v_apercu := public.apercu_crg_lot(p_org, p_debut, p_fin);
  for x in select value from jsonb_array_elements(v_apercu -> 'mandats') loop
    if x ->> 'statut' = 'deja' then
      v_deja := v_deja || jsonb_build_array(jsonb_build_object('mandat_id', x -> 'mandat_id', 'numero', x -> 'numero', 'proprietaire', x -> 'proprietaire', 'crg_numero', x -> 'crg_numero'));
    elsif x ->> 'statut' = 'sans_mouvement' and not coalesce(p_inclure_vides, false) then
      v_vides := v_vides || jsonb_build_array(jsonb_build_object('mandat_id', x -> 'mandat_id', 'numero', x -> 'numero', 'proprietaire', x -> 'proprietaire'));
    else
      begin
        v_id := public.valider_crg((x ->> 'mandat_id')::uuid, p_debut, p_fin);
        select numero into v_numero from public.crg where id = v_id;
        v_generes := v_generes || jsonb_build_array(jsonb_build_object('mandat_id', x -> 'mandat_id', 'numero', x -> 'numero', 'proprietaire', x -> 'proprietaire',
                                                                       'crg_id', v_id, 'crg_numero', v_numero));
      exception when others then
        -- Un mandat en échec n'arrête pas les autres. Seul un message métier (GFxxx) est rendu tel quel.
        v_echecs := v_echecs || jsonb_build_array(jsonb_build_object('mandat_id', x -> 'mandat_id', 'numero', x -> 'numero', 'proprietaire', x -> 'proprietaire',
          'message', case when sqlstate like 'GF%' then sqlerrm else 'Le calcul n''a pas pu aboutir pour ce mandat.' end));
      end;
    end if;
  end loop;
  return jsonb_build_object('periode_debut', p_debut, 'periode_fin', p_fin, 'generes', v_generes, 'deja', v_deja, 'sans_mouvement', v_vides, 'echecs', v_echecs);
end $$;

-- Espace du propriétaire : la fiche du mandat annonce la base des honoraires (seule différence avec la migration 36).
create or replace function public.espace_proprietaire(p_jeton text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_prop uuid; p public.proprietaires;
begin
  if length(coalesce(p_jeton, '')) < 48 then return null; end if;
  select proprietaire_id into v_prop from public.acces_proprietaires where jeton_empreinte = private.empreinte(p_jeton) and revoque_le is null;
  if v_prop is null then return null; end if;
  select * into p from public.proprietaires where id = v_prop;
  if not private.offre_comprend(p.organisation_id, 'extranet_proprietaire') then return null; end if;
  return jsonb_build_object(
    'agence', (select jsonb_build_object('nom', coalesce(m.raison_sociale, o.nom), 'adresse', coalesce(m.adresse, o.adresse), 'code_postal', coalesce(m.code_postal, o.code_postal),
                 'ville', coalesce(m.ville, o.ville), 'couleur', m.couleur, 'telephone', m.telephone, 'email', m.email_contact)
               from public.organisations o left join public.organisation_marque m on m.organisation_id = o.id where o.id = p.organisation_id),
    'proprietaire', trim(coalesce(p.civilite, '') || ' ' || p.prenom || ' ' || p.nom),
    'mandats', (select coalesce(jsonb_agg(jsonb_build_object('numero', md.numero, 'date_debut', md.date_debut, 'date_fin', md.date_fin, 'taux_honoraires', md.taux_honoraires,
        'base_honoraires', md.base_honoraires,
        'logements', (select coalesce(jsonb_agg(jsonb_build_object('designation', l.designation, 'adresse', l.adresse, 'code_postal', l.code_postal, 'ville', l.ville,
            'locataire', (select string_agg(trim(lo.prenom || ' ' || lo.nom), ' et ') from public.baux b join public.bail_parties bp on bp.bail_id = b.id join public.locataires lo on lo.id = bp.locataire_id
                           where b.lot_id = l.id and b.statut = 'actif'),
            'loyer_cents', (select b.loyer_cents from public.baux b where b.lot_id = l.id and b.statut = 'actif' limit 1),
            'charges_cents', (select b.charges_cents from public.baux b where b.lot_id = l.id and b.statut = 'actif' limit 1),
            'dernier_loyer', (select jsonb_build_object('periode_debut', e.periode_debut, 'statut', e.statut, 'reste_cents', e.reste_cents, 'en_retard', e.en_retard)
                               from public.echeances_etat e join public.baux b on b.id = e.bail_id
                              where b.lot_id = l.id and b.statut = 'actif' and e.nature = 'loyer' and e.periode_debut <= current_date order by e.periode_debut desc limit 1)
          ) order by l.designation), '[]'::jsonb) from public.lots l where l.mandat_id = md.id and not l.est_demo)
      ) order by md.numero), '[]'::jsonb) from public.mandats md where md.proprietaire_id = v_prop),
    'crg', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'numero', c.numero, 'mandat_numero', md.numero, 'periode_debut', c.periode_debut, 'periode_fin', c.periode_fin,
        'encaisse_cents', c.encaisse_cents, 'honoraires_ht_cents', c.honoraires_ht_cents, 'tva_cents', c.tva_cents, 'depenses_cents', c.depenses_cents, 'net_cents', c.net_cents,
        'reversement_cents', c.reversement_cents) order by c.periode_fin desc, c.numero desc), '[]'::jsonb)
      from (select * from public.crg where statut = 'valide' and mandat_id in (select id from public.mandats where proprietaire_id = v_prop) order by periode_fin desc, numero desc limit 36) c
      join public.mandats md on md.id = c.mandat_id));
end $$;

-- Règles d'accès -------------------------------------------------------------------------------------------------------------
alter table public.crg_envois enable row level security;
revoke all on public.crg_envois, public.crg_envoi_etat from anon, authenticated;
grant select on public.crg_envois, public.crg_envoi_etat to authenticated;
grant all on public.crg_envois to service_role;
grant select on public.crg_envoi_etat to service_role;
create policy crg_envois_lecture on public.crg_envois for select to authenticated using (private.peut_lire(organisation_id));
revoke execute on function public.tracer_envoi_crg(uuid, text, text, boolean), public.apercu_crg_lot(uuid, date, date), public.generer_crg_lot(uuid, date, date, boolean) from public, anon;
grant execute on function public.tracer_envoi_crg(uuid, text, text, boolean), public.apercu_crg_lot(uuid, date, date), public.generer_crg_lot(uuid, date, date, boolean) to authenticated, service_role;
-- espace_proprietaire garde sa règle d'origine : ouvert au lien du propriétaire (anon), jamais au compte connecté.
revoke execute on function public.espace_proprietaire(text) from public, anon, authenticated;
grant execute on function public.espace_proprietaire(text) to anon, authenticated, service_role;
