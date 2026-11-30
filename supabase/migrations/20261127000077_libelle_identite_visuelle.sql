-- Tableau comparatif des offres : la fonction « identite_visuelle » (Plus et Pro Agence) couvre désormais aussi la signature et le tampon (migration 76).
-- Seul le libellé affiché change. Idempotent : rejouable sans effet. Retour arrière : supabase/retour/20261127000077_libelle_identite_visuelle.sql
update public.fonctionnalites set libelle = 'Logo, couleur, signature et tampon de votre espace' where code = 'identite_visuelle';
