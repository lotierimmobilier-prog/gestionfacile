-- L'attestation CAF « aide versée au bailleur » porte l'IBAN du bailleur. Seul le PROPRIÉTAIRE du compte la délivre : cette fonction lui rend l'IBAN CHIFFRÉ
-- (le serveur le déchiffre avec CLE_CHIFFREMENT, qui n'est jamais en base) sans passer par la clé de service. Elle ne rend rien à un autre rôle. Code : GF300.
create function public.iban_chiffre_pour_attestation(p_org uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.role_dans(p_org) is distinct from 'proprietaire' then raise exception 'Seul le propriétaire du compte délivre cette attestation.' using errcode = '42501'; end if;
  return (select c.iban_chiffre from public.coordonnees_paiement c where c.organisation_id = p_org);
end $$;
revoke execute on function public.iban_chiffre_pour_attestation(uuid) from public, anon;
grant execute on function public.iban_chiffre_pour_attestation(uuid) to authenticated, service_role;
