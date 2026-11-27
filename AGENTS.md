<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Conventions du projet

- Lire `docs/CAHIER_DES_CHARGES.md` avant tout nouveau lot. Avancer lot par lot : tests des règles métier d'abord.
- Identifiants, commentaires et messages en français ; vouvoiement dans l'interface.
- Montants en centimes entiers (`src/lib/argent.ts` pour l'affichage). Dates en `date`, fuseau Europe/Paris.
- Toute table porte `organisation_id` et des règles RLS ; les fonctions d'aide vivent dans le schéma `private`.
  Chaque migration a ses vérifications dans `supabase/tests/`, dont le cloisonnement entre comptes.
- Erreurs métier : code SQLSTATE `GFxxx` et message rédigé pour l'utilisateur (`src/lib/erreurs.ts`).
- Prix et limites des offres en table, jamais dans le code. Nom du produit : `src/lib/produit.ts` uniquement.
- Une écriture validée ne se modifie pas : contrepassation. Les soldes sont des vues.
- Règles de bail (prorata, dépôt, IRL, DPE…) : reprendre `@lotier/bail-core` (dépôt BailFlow) plutôt que les réécrire.
- Ce dépôt est public : ni données de clients, ni captures ou analyses de logiciels tiers.
