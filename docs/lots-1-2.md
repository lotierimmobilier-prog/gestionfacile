# Lots 1 et 2 — arborescence, schéma, tests

## Arborescence

```
supabase/migrations/   20261127000001_socle.sql · 20261127000002_grand_livre.sql
supabase/tests/        00_stub_supabase.sql · 01_outils.sql · 10_socle.sql · 20_grand_livre.sql · run.sh
dev/                   pile-locale.sh (Postgres Supabase, GoTrue, PostgREST, Kong) · kong.yml
src/lib/               produit · argent · types · droits · offres · erreurs · a-faire · session
                       actions-compte · actions-biens · supabase/serveur · __tests__/regles.test.ts
src/components/        ui (Bouton, Plaque, Partie, Champ avec aide, Etat, Message) · logements (Registre, Places) · formulaires · navigation
src/app/(public)/      accueil · connexion · inscription
src/app/bienvenue/     accueil guidé en trois questions
src/app/(app)/         tableau-de-bord · biens · abonnement · parametres
src/proxy.ts           session rafraîchie, pages de gestion fermées aux visiteurs
e2e/parcours.spec.ts   parcours de bout en bout et captures (docs/captures/lot-1)
```

## Schéma — lot 1

| Table | Rôle |
|---|---|
| `profils` | Une ligne par personne inscrite |
| `organisations` | Le compte : particulier, SCI ou agence |
| `organisation_membres` | Appartenance et rôle |
| `plans`, `fonctionnalites`, `plan_fonctionnalites` | Offres, prix, limite de lots, fonctions ouvertes |
| `abonnements` | Offre en vigueur du compte, essai ; modifiable par le serveur seulement |
| `organisation_facturation` | Identifiants Stripe, invisibles du navigateur |
| `lots` | Version minimale (désignation, adresse, statut, exemple) ; fiche complète au lot 3 |
| `journal_audit` | Écrit par déclencheurs, lisible par le propriétaire du compte |

Fonctions : `creer_organisation`, `a_fonctionnalite`, `quota_lots`, `charger_exemple`, `supprimer_exemple`.
Erreurs métier : `GF001` limite de lots, `GF002` second compte gratuit, `GF003` dernier propriétaire.

## Schéma — lot 2

| Table ou vue | Rôle |
|---|---|
| `comptes` | Plan de comptes posé à la création (411 locataires, 512 banque, 706 loyers, 165 dépôts… ; 404, 5121 et 7061 pour les agences) |
| `journaux` | VT, BQ, AC, OD, AN |
| `periodes` | Exercices, ouverts ou clôturés, sans chevauchement |
| `ecritures`, `ecriture_lignes` | Brouillon puis validée ; numéro continu à la validation ; tiers et lettrage sur les lignes |
| `soldes_comptes`, `soldes_tiers` | Vues calculées sur les écritures validées |

Fonctions : `creer_ecriture`, `valider_ecriture`, `contrepasser`, `lettrer`, `cloturer_periode`.
Erreurs métier : `GF010` déséquilibre, `GF011` écriture validée intouchable, `GF012` lettrage, `GF013` contrepassation, `GF014` période.

## Tests

| Suite | Commande | Vérifications |
|---|---|---|
| Règles SQL du socle | `npm run test:sql` | 54 : inscription, compte gratuit unique, essai Pro, limite de lots, exemple hors limite, offre non modifiable par le client, cloisonnement entre comptes, visiteur anonyme, rôles, dernier propriétaire, journal d'audit |
| Règles SQL du grand livre | `npm run test:sql` | 55 : mise en place, équilibre, refus, immutabilité, lettrage, contrepassation, numérotation, périodes, cloisonnement, rôles |
| Règles TypeScript | `npm test` | 20 : montants, rôles, quota, essai, erreurs, liste « À faire » |
| Bout en bout | `npm run test:e2e` | 4 parcours : particulier jusqu'au blocage du 3e lot, agence à l'essai, téléphone, accès refusé sans connexion |

## Charte : la plaque et le registre

Deux objets du métier portent l'identité : la **plaque de numéro en émail bleu**, qui désigne chaque logement
(le numéro est lu dans l'adresse), et la **ligne de registre** : les listes sont des lignes réglées, pas des cartes.
Fond blanc, encre bleu nuit, une seule couleur (bleu émail `#1B3F94`) ; rouge et vert réservés aux états.
Une seule famille de caractères, l'Archivo : étroite et grasse pour les titres et les plaques, normale pour le texte.
Les places de l'offre gratuite se voient : une plaque pleine par logement, une plaque « libre » par place restante.
Les offres se comparent dans un barème (tableau), comme chez Signabail. Les jetons sont dans `src/app/globals.css`.
