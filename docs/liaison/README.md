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

Minimisation : ni loyer, ni dépôt de garantie, ni naissance, ni e-mail ou téléphone des locataires.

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
