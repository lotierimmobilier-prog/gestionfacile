# Règles de gestion validées — compte Agence (novembre 2026)

Décisions validées par Jérôme Bouba le 2026-11-30, à l'issue du lot « Pro Agence » (migrations 70 à 75).
Toute évolution de ces règles est une décision de Jérôme : ne pas les modifier au passage d'une autre tâche.

## 1. Reprise d'historique (migration 70)
- Un bail peut être repris « à jour jusqu'au mois M », avec un solde dû ou une avance à cette date.
- Les loyers antérieurs sont archivés (jamais effacés) : ni appelés, ni en retard, ni relancés. L'opération est annulable.
- **Comptabilité** : le solde de reprise passe par le compte d'attente 467 (journal AN, à-nouveau). Jamais en produit : l'agence n'a pas encaissé ces sommes.
- **Paiement sur un solde de reprise** : il compte comme un encaissement dans les CRG, les honoraires et le fiscal.

## 2. Répartition d'un paiement partiel (migration 73)
- Un paiement partiel est réparti entre loyer et charges **au prorata** de la composition de l'échéance, par cumul arrondi (la somme des parts retombe exactement sur le loyer).
- C'est une **pratique de gestion**, pas une règle de loi.
- Si l'agence souhaite une autre règle (charges d'abord, loyer d'abord…), c'est un paramètre à créer, pas une modification du calcul.

## 3. Compte rendu de gestion (CRG, migrations 73-74)
- **Visibilité propriétaire** : un CRG validé apparaît dans l'espace du propriétaire dès sa validation, avant tout envoi par e-mail.
- Un CRG émis garde la base d'honoraires avec laquelle il a été calculé et ne se recalcule jamais.
- **Changement de mandat d'un logement dont le bail est terminé** : l'historique des CRG de ce logement est touché. À faire en connaissance de cause.
- L'envoi par e-mail exige un serveur SMTP configuré ; sinon les CRG restent « à envoyer ».

## Où c'est dans le code
- Reprise : `supabase/migrations/20261127000070_reprise_historique.sql`, `src/lib/reprise-historique.ts`
- Solde unique : `20261127000071_solde_location.sql`, `src/lib/solde-location.ts`
- CRG : `20261127000073_crg_base_honoraires_depot.sql`, `20261127000074_crg_lot_envois.sql`, `src/lib/crg-lot.ts`
- Retours arrière : `supabase/retour/`
