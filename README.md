# Gestion locative — du particulier à l'agence

Plateforme de gestion locative : gratuite jusqu'à 2 lots pour les particuliers, édition Pro pour les agences.
Même famille que Signabail (baux) et Constatio (états des lieux).

- Cahier des charges et plan de livraison : [docs/CAHIER_DES_CHARGES.md](docs/CAHIER_DES_CHARGES.md)
- Lots livrés (schéma, tests) : [docs/lots-1-2.md](docs/lots-1-2.md)
- Captures des écrans : [docs/captures/lot-1](docs/captures/lot-1)

## Démarrer en local

Il faut Node 22, Docker et `psql`.

```bash
npm install
dev/pile-locale.sh start     # base, authentification et API ; écrit .env.local
npm run dev                  # http://127.0.0.1:3000
```

Si Docker Hub refuse les téléchargements : `REGISTRE=mirror.gcr.io/ dev/pile-locale.sh start`.

## Tests

```bash
npm test             # règles TypeScript
npm run test:sql     # migrations et règles d'accès, sur un Postgres local jetable
npm run test:e2e     # parcours de bout en bout (pile locale démarrée)
```

## Conventions

Identifiants et commentaires en français, vouvoiement dans l'interface. Montants en centimes entiers.
Toute donnée appartient à une organisation et passe par les règles RLS. Les prix et les limites des offres
se lisent en base, jamais dans le code. Une écriture comptable validée ne se modifie pas : on la contrepasse.
