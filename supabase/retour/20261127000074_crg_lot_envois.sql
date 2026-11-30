-- Retour arrière de la migration 20261127000074 (CRG en lot, suivi des envois). Jamais joué au démarrage : à lancer à la main, après sauvegarde.
-- Efface le suivi des envois (table crg_envois) ; les comptes rendus eux-mêmes ne sont pas touchés.
-- Rétablit espace_proprietaire dans sa version de la migration 36.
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

drop function public.generer_crg_lot(uuid, date, date, boolean);
drop function public.apercu_crg_lot(uuid, date, date);
drop function public.tracer_envoi_crg(uuid, text, text, boolean);
drop view public.crg_envoi_etat;
drop table public.crg_envois;
