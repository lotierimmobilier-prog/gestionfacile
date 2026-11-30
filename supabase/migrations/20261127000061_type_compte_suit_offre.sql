-- Le type du compte suit l'offre : une offre Pro Agence fait un compte « Agence », une offre pour particuliers fait un « Particulier » (une SCI reste une SCI).
-- Joué à chaque changement d'offre : paiement Stripe, résiliation, activation par l'administration, essai d'une formule. Quand le compte devient une agence,
-- les comptes comptables de gérance (404, 5121, 7061) sont créés s'ils manquent : les mandats et les comptes rendus de gestion en ont besoin. Rien n'est supprimé
-- quand un compte redevient particulier : ses données et ses comptes restent. Code : GF005.
create function private.aligner_type_organisation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_edition public.edition; v_type public.organisation_type;
begin
  select edition into v_edition from public.plans where code = new.plan_code;
  select type into v_type from public.organisations where id = new.organisation_id;
  if v_edition = 'pro' and v_type <> 'agence' then
    update public.organisations set type = 'agence' where id = new.organisation_id;
    insert into public.comptes (organisation_id, numero, libelle, nature, est_systeme) values
      (new.organisation_id, '404',  'Propriétaires mandants',   'tiers',      true),
      (new.organisation_id, '5121', 'Banque — fonds mandants',  'tresorerie', true),
      (new.organisation_id, '7061', 'Honoraires de gestion',    'produit',    true)
    on conflict do nothing;
  elsif v_edition = 'particulier' and v_type = 'agence' then
    update public.organisations set type = 'particulier' where id = new.organisation_id;
  end if;
  return new;
end $$;
create trigger abonnements_type_organisation after update of plan_code on public.abonnements
  for each row when (old.plan_code is distinct from new.plan_code) execute function private.aligner_type_organisation();

-- Mise en conformité des comptes existants (aujourd'hui : un seul compte, celui des essais, est en décalage).
update public.organisations o set type = 'particulier'
  from public.abonnements a join public.plans p on p.code = a.plan_code
 where a.organisation_id = o.id and p.edition = 'particulier' and o.type = 'agence';
