# Liaison Signabail, Constatio et Quittancio

Le bail signé avec Signabail et l'état des lieux signé avec Constatio arrivent tout seuls dans les documents du bailleur, dans
Quittancio, rangés dans la bonne location.

## Qui fait quoi

| Côté | Rôle |
|---|---|
| **Quittancio** (ce dépôt) | Reçoit, vérifie, range, journalise : `POST /api/liaison/documents`, migration `20261127000025_liaison_documents.sql`, Paramètres › « Signabail et Constatio ». Testé de bout en bout. |
| **Signabail** | Envoie le PDF du bail quand il est **signé** (planificateur toutes les 15 minutes). |
| **Constatio** | Envoie le PDF de l'état des lieux quand il est **signé** (fonction `quittancio` + tâche toutes les 15 minutes). |

Le code d'envoi des deux autres services appartient à leurs dépôts : il n'est pas conservé ici (ce dépôt est public). Il a été testé
séparément et se livre sous forme de correctifs à appliquer dans chaque dépôt.

## Le message (version 1)

`POST https://quittancio.fr/api/liaison/documents`, en-tête `X-Partenaire-Signature: t=<secondes>,v1=<HMAC-SHA256 hex de "t.corps">`
(même format qu'entre Signabail et Constatio ; un secret par expéditeur ; refusé au-delà de 5 minutes d'écart).

```json
{
  "id": "signabail-bail-signe-<id>",
  "source": "signabail | constatio",
  "type": "bail.signe | edl.termine",
  "test": false,
  "cree_le": "2026-11-20T10:00:00Z",
  "compte": { "id": "<compte dans la source>", "email": "<adresse vérifiée du titulaire>" },
  "logement": { "adresse": "...", "code_postal": "...", "ville": "..." },
  "locataires": [{ "prenom": "...", "nom": "..." }],
  "document": { "nom": "....pdf", "sha256": "<hex>", "pdf_base64": "..." }
}
```

Minimisation (version 1) : ni loyer, ni dépôt de garantie, ni naissance, ni e-mail ou téléphone des locataires.

### Version 2 : la reprise complète du bail signé (Signabail seulement, bloc facultatif)

Décision de Jerome (2026-11-29) : « reprendre tout si signé via Signabail ». Un bloc `reprise` s'ajoute au message `bail.signe`.
Sans lui, rien ne change (version 1). Ignoré pour Constatio.

```json
"reprise": {
  "logement": { "adresse": "...", "code_postal": "...", "ville": "...", "type": "appartement", "surface_m2": 41.5, "nb_pieces": 2, "reference_fiscale": "69123A456789", "dpe_classe": "C" },
  "locataires": [{ "civilite": "Mme", "prenom": "...", "nom": "...", "email": "...", "telephone": "..." }],
  "bail": { "type": "vide", "date_debut": "2026-12-01", "date_fin": null, "loyer_cents": 65000, "charges_cents": 5000, "mode_charges": "provision",
            "depot_garantie_cents": 65000, "jour_echeance": 1, "terme": "a_echoir" }
}
```

Ce que fait Quittancio (`reprendre_bail_signe`, clé de service seulement, migration 52) : crée le logement s'il n'existe pas (adresse ambiguë ou
limite de l'offre atteinte : rien n'est créé), complète seulement les champs VIDES d'un logement existant, reprend ou crée les locataires,
crée la location avec ses échéances et rattache le PDF à cette location. Une location déjà en cours n'est jamais remplacée ; un bail
commencé il y a plus de 62 jours ou aux montants illisibles ne crée rien. Le journal dit `complete`, `partielle` ou `aucune`, avec le motif.
La réponse porte `reprise: "complete" | "partielle" | "aucune"`. Le code d'envoi côté Signabail reste à ajouter dans le dépôt Signabail.

| `statut` | Sens | L'expéditeur… |
|---|---|---|
| `recu`, `deja` | rangé / déjà reçu | trace et n'insiste plus |
| `refuse` | refusé (trop lourd, espace plein, contenu actif), visible chez le bailleur | idem |
| `ignore` | message d'essai | idem |
| `inconnu` | liaison non activée par ce bailleur | réessaie pendant 14 jours |

Autres : 400 forme invalide, 401 signature, 413 trop gros, 503 liaison non réglée.

## Ce que fait Quittancio

1. Vérifie la signature avec le secret de la source déclarée.
2. Retrouve le compte : compte déjà relié, ou même adresse e-mail que le titulaire — ET accord du titulaire (Paramètres).
3. Range le PDF avec les règles du dépôt manuel (2 Mo, sans contenu actif, quota de l'offre).
4. Rattache au logement (adresse), puis à la location (nom du locataire) ; en cas de doute, il reste au logement : on ne devine pas.
5. Partage avec le locataire seulement si le titulaire a demandé le partage automatique.
6. Journalise chaque message, reçu ou refusé.

## Mise en service

1. Un secret par expéditeur, 32 caractères au moins (`openssl rand -hex 32`), jamais dans un dépôt :
   `SIGNABAIL_WEBHOOK_SECRET` et `CONSTATIO_WEBHOOK_SECRET` sur Quittancio ; la même valeur en `QUITTANCIO_WEBHOOK_SECRET`
   côté expéditeur, avec `QUITTANCIO_WEBHOOK_URL` = `https://quittancio.fr/api/liaison/documents`.
2. Appliquer les correctifs d'envoi dans les dépôts Signabail et Constatio (Constatio : migration + `supabase functions deploy quittancio --no-verify-jwt`).
3. Chaque bailleur utilise la même adresse e-mail partout, puis active la liaison dans ses paramètres.

Tant que les secrets ne sont pas réglés, tout est inerte.


## Liaison authentifiée (migration 60) : relier avant de transférer

Plus aucune correspondance par adresse e-mail : un compte n'est accepté que s'il a été **relié** par son titulaire.

1. Quittancio › Paramètres › « Signabail et Constatio » › « Relier mon compte Signabail » (ou Constatio) : un **code à usage unique** s'affiche (`K3M9Z-BXD4T`, 15 minutes, haché en base, un seul code valable à la fois).
2. Le titulaire saisit ce code dans Signabail ou Constatio (« Relier à Quittancio »). Le service appelle `POST /api/liaison/relier`, message signé comme les autres (`X-Partenaire-Signature`) :

```json
{ "id": "liaison-<uuid>", "source": "signabail | constatio", "type": "liaison.demande", "cree_le": "2026-11-30T08:00:00Z",
  "code": "K3M9Z-BXD4T", "compte": { "id": "<identifiant du compte chez la source>", "email": "<adresse vérifiée>" } }
```

Réponses : `200 { "statut": "ok", "compte": "<nom du compte Quittancio>" }` (relié), `200 { "statut": "refuse" }` (code inconnu, expiré ou déjà utilisé), `200 { "statut": "conflit" }`
(ce compte est déjà relié à un autre compte Quittancio), `401` signature, `429` trop d'essais (8 refus par compte et par 10 minutes), `503` non réglé.

3. Ensuite, les messages de `POST /api/liaison/documents` portent `compte.id` = l'identifiant du compte relié ; sans liaison, la réponse est `inconnu`.
4. Le titulaire peut **délier** à tout moment dans Quittancio : les messages suivants reçoivent `inconnu`. Les documents déjà reçus restent.
