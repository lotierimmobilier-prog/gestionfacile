-- =============================================================================
-- Lot 6 — nouvelle adresse du locataire parti.
-- -----------------------------------------------------------------------------
-- Le décompte de sortie et le chèque de restitution partent à la nouvelle
-- adresse du locataire, qu'il doit communiquer à la remise des clés (loi du
-- 6 juillet 1989, art. 22). Elle se complète ou se corrige même après la clôture.
-- =============================================================================
alter table public.departs
  add column nouvelle_adresse text check (length(nouvelle_adresse) <= 200),
  add column nouveau_code_postal text check (nouveau_code_postal ~ '^[0-9]{5}$'),
  add column nouvelle_ville text check (length(nouvelle_ville) <= 100);

create function public.enregistrer_adresse_depart(p_depart uuid, p_adresse text, p_code_postal text, p_ville text) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.departs;
begin
  select * into d from public.departs where id = p_depart;
  if d.id is null or not private.peut_gerer(d.organisation_id) then raise exception 'Action non autorisée.' using errcode = '42501'; end if;
  if nullif(btrim(p_code_postal), '') is not null and btrim(p_code_postal) !~ '^[0-9]{5}$' then
    raise exception 'Le code postal comporte 5 chiffres.' using errcode = 'GF080';
  end if;
  update public.departs set nouvelle_adresse = nullif(btrim(p_adresse), ''), nouveau_code_postal = nullif(btrim(p_code_postal), ''),
         nouvelle_ville = nullif(btrim(p_ville), '') where id = p_depart;
end $$;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function public.espace_locataire(text) to anon;
revoke execute on function public.admin_designer(text), public.admin_retirer(text) from authenticated;
