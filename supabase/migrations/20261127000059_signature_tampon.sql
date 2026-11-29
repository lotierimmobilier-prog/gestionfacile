-- Signature et tampon de l'agence (offre Pro Agence) : deux images posées sur les documents à signer (quittances, appels de loyer, lettres, attestation CAF).
-- Même forme que le logo : PNG, JPEG ou WebP, 200 Ko au plus, stockées en base64 dans organisation_marque. Le serveur les nettoie avant de les ranger
-- (fond blanc rendu transparent, taille réduite). Réservées à l'offre Pro Agence : la base le vérifie à l'écriture. Code : GF004.
alter table public.organisation_marque
  add column signature_type   text check (signature_type in ('image/png', 'image/jpeg', 'image/webp')),
  add column signature_base64 text check (signature_base64 ~ '^[A-Za-z0-9+/]+={0,2}$' and length(signature_base64) <= 273068),
  add column tampon_type      text check (tampon_type in ('image/png', 'image/jpeg', 'image/webp')),
  add column tampon_base64    text check (tampon_base64 ~ '^[A-Za-z0-9+/]+={0,2}$' and length(tampon_base64) <= 273068),
  add constraint organisation_marque_signature_paire check ((signature_type is null) = (signature_base64 is null)),
  add constraint organisation_marque_tampon_paire check ((tampon_type is null) = (tampon_base64 is null));

-- Réservées à l'offre Pro Agence sans rien changer au contrôle existant : pour private.verifier_marque (migration 28), ces colonnes ne font pas partie
-- de « couleur et logo », elles comptent donc comme informations d'agence et exigent la fonctionnalité « marque_personnalisee » (Pro Agence seulement).

-- Le journal d'audit ne garde pas le contenu des images.
create or replace function private.journaliser_marque() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_ligne jsonb := to_jsonb(coalesce(new, old)) - 'logo_base64' - 'signature_base64' - 'tampon_base64';
begin
  if not exists (select 1 from public.organisations where id = (v_ligne ->> 'organisation_id')::uuid) then
    return null;
  end if;
  insert into public.journal_audit (organisation_id, user_id, action, entite, entite_id, details)
  values ((v_ligne ->> 'organisation_id')::uuid, (select auth.uid()),
          case tg_op when 'INSERT' then 'creation' when 'UPDATE' then 'modification' else 'suppression' end,
          tg_table_name, (v_ligne ->> 'organisation_id')::uuid,
          v_ligne || jsonb_build_object('logo', (coalesce(new, old)).logo_base64 is not null, 'signature', (coalesce(new, old)).signature_base64 is not null, 'tampon', (coalesce(new, old)).tampon_base64 is not null));
  return null;
end $$;
