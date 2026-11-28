# Quittancio — cahier des charges

Plateforme de gestion locative, du particulier à l'agence.

Version retenue le 27/11/2026 : **plateforme complète** (éditions Particulier et Pro), **gratuite jusqu'à 2 lots**.
Ce document remplace le prompt maître d'origine. Il en garde les décisions et y ajoute ce que l'examen
de Signabail, de Constatio et de LOCADYS (module de Collab) a montré.

Les analyses détaillées des deux logiciels de référence et leurs captures ne sont pas dans ce dépôt, qui est public.

## 1. Règles impératives

1. Les logiciels de référence ne servent qu'à délimiter le périmètre. Code, textes, nom et charte sont originaux.
2. Une seule base de code et une seule base de données ; deux éditions activées par des fonctionnalités
   rattachées à l'offre : **Particulier** (gratuit jusqu'à 2 lots, puis Plus) et **Pro** (agences).
3. Français, droit français du bail, montants en centimes entiers, dates en `date`, fuseau Europe/Paris, hébergement en UE.
4. Avancer par lots. Pour chaque lot : migrations SQL, données d'exemple, tests des règles métier écrits
   avant le code, puis captures des écrans. Pas de lot suivant tant que les tests ne passent pas.
5. Le nom du produit se lit dans `src/lib/produit.ts`, nulle part ailleurs.
6. Conventions de la famille (Signabail, Constatio, Collab) : identifiants et commentaires en français,
   vouvoiement, une fonction pure et testée par règle, chaque règle juridique cite son article,
   barèmes et paramètres légaux datés en table, jamais dans le code.

## 2. Ce que l'existant change

| Constat | Conséquence |
|---|---|
| LOCADYS (dans Collab) couvre déjà presque toute l'édition Pro : quittancement, imputation, honoraires, CRG, reversements, SEPA, rapprochement, relances, révision, régularisation, dépôt de garantie. Il est mono-agence, sans RLS, sans grand livre en partie double pour la gérance. | L'édition Pro d'ici n'est pas un second LOCADYS : c'est la version multi-agences, vendable à d'autres cabinets. On **porte les modules de règles purs et leurs tests** au lieu de les réécrire. LOTIER bascule de son ancien logiciel vers LOCADYS le 31/12/2026 ; cette bascule ne dépend pas de ce dépôt. |
| `@lotier/bail-core` (dans Signabail) regroupe déjà, sans dépendance à une base : centimes, prorata, dépôt de garantie, IRL et cycle de révision, gel DPE, zones d'encadrement, préavis, diagnostics, montants en lettres. | À réutiliser à partir du lot 3, par dépendance ou par copie versionnée, plutôt que de recoder ces règles. |
| Signabail et Constatio échangent déjà par webhooks signés (`X-Partenaire-Signature`, HMAC-SHA256) et par « lien de passage » signé de 60 secondes. Il n'y a pas de connexion unique. | Même protocole ici : pas de nouveau mécanisme. |
| Manquent aujourd'hui : dans Signabail, une entrée pour créer un bail depuis l'extérieur et l'envoi du bail signé ; dans Constatio, l'envoi de l'état des lieux signé. | Ces trois points sont à développer dans ces deux dépôts pour que la boucle soit complète (lot 6 bis). |
| Constatio repose sur Supabase (Auth, RLS, tests SQL, pile locale). | Même socle ici : mêmes tables de comptes (`profils`, `organisations`, `organisation_membres`), même outillage. |

## 3. Vision produit

Accompagner le propriétaire du premier appartement jusqu'au portefeuille confié à une agence, et l'agence
de 50 à 5 000 lots, avec la même interface.

| Offre | Pour qui | Prix | Contenu |
|---|---|---|---|
| **Gratuit** | Bailleur de 1 ou 2 lots | 0 € à vie | Biens, baux, loyers, quittances, révision, régularisation, états des lieux, compte locatif, aide à la déclaration, rappels |
| **Plus** | Au-delà de 2 lots | à fixer (paliers 3-5, 6-10, 11-20 lots) | + envois automatiques, espace locataire, modèles personnalisés, export comptable, SCI et indivision, signature électronique, synchronisation bancaire |
| **Pro Agence** | Agence carte G | à fixer ; pas de limite de lots | + couleur, logo et informations légales de l'agence, mandats, comptabilité mandant, quittancement en masse, honoraires, CRG, reversements, SEPA et CAMT, fournisseurs, assurances pour compte, répartition d'immeuble, contentieux, équipes, espace propriétaire |

Trois leviers en plus de l'abonnement :

- **Actes à l'unité** : un compte gratuit qui signe un bail (Signabail) ou fait un état des lieux (Constatio) paie cet acte.
- **Passerelle vers l'agence** : « Confier ma gestion » transmet le dossier à une agence partenaire, avec l'accord du propriétaire.
- **Plafonds du gratuit** : imports par IA et stockage limités, pour que le gratuit reste soutenable.

## 4. Automatisation : l'outil prépare, l'utilisateur valide

| Événement | Ce que l'outil fait seul | Ce que l'utilisateur fait |
|---|---|---|
| Échéance du loyer | Avis d'échéance généré et envoyé | Rien |
| Virement reçu (banque synchronisée) | Paiement rapproché, quittance envoyée | Rien, ou un clic si le rapprochement est incertain |
| Retard de paiement | Relances graduées préparées | Valide la mise en demeure |
| Nouvel indice publié | Révision calculée, lettre prête ; hausse refusée si DPE F ou G | Un clic |
| Fin d'exercice | Régularisation des charges calculée, déclaration pré-remplie | Vérifie et valide |
| Chaque année | Demande d'attestation d'assurance au locataire, rappels d'entretien | Rien |
| Bail signé dans Signabail | Location, échéancier et dépôt de garantie créés | Vérifie |
| État des lieux de sortie dans Constatio | Départ ouvert, retenues proposées | Valide le décompte |

Tout acte qui engage juridiquement reste soumis à une validation explicite.

## 5. Architecture

- Next.js 16 (App Router), TypeScript, Tailwind 4. Supabase : Postgres, Auth, Storage, RLS, tâches planifiées.
  Stripe pour l'abonnement. Session en cookies httpOnly, jamais de jeton dans l'URL.
- Multi-comptes : tout appartient à une `organisation` ; les droits passent par `organisation_membres`
  (propriétaire, gestionnaire, comptable, assistant, lecture seule ; `mandant` et `locataire` pour les espaces en ligne).
- Offres et fonctionnalités en table (`plans`, `fonctionnalites`, `plan_fonctionnalites`, `abonnements`),
  vérifiées par la base et reflétées par l'interface.
- Grand livre au cœur : chaque événement métier écrit une écriture équilibrée ; les soldes sont des vues.
  Caché en édition Particulier.
- Traitements par lots : prévisualisation, validation, annulation complète.
- Journal d'audit, périodes verrouillables, contrepassation au lieu de suppression.

## 6. Moteurs métier et cas de test obligatoires

Échéancier et quittancement · paiements et lettrage · révision (unitaire et en masse) · charges ·
dépôt de garantie · départ du locataire · relances · honoraires · CRG et reversements · assurances ·
fiscalité · exports.

- entrée le 15 mars, 600 € + 50 € → prorata 17/31 **(fait)** ;
- IRL 144,51 → 145,77 sur 507 € → 511,42 € ; même cas avec un DPE G → refusé **(fait)** ;
- dépôt de 1 200 € pour 600 € hors charges en location vide → bloqué **(fait)** ;
- 500 € de charges contre 600 € de provisions → 100 € à rembourser **(fait)** ;
- loyer de décembre encaissé en janvier → recette de l'année suivante ;
- paiement partiel → reçu, pas quittance **(fait)** ;
- honoraires de 7 % HT sur 650 € encaissés dont 500 € de dépôt → assiette 150 €, honoraires 10,50 € HT **(fait)** ;
- facture sur un mandat débiteur → paiement bloqué ;
- pointe de trésorerie déséquilibrée → reversements bloqués ;
- 3e lot sur un compte gratuit → écran d'abonnement **(fait, lot 1)**.

## 7. Plan de livraison

| Lot | Contenu | État |
|---|---|---|
| 1 | Socle : comptes, rôles, RLS, offres et fonctionnalités, limite de lots, charte, accueil guidé, données d'exemple | **Livré** |
| 2 | Grand livre : comptes, journaux, écritures, périodes, contrepassation, lettrage, soldes | **Livré (base et règles ; pas d'écran, par conception)** |
| 3 | Référentiel : locataires, baux, parties, premiers champs de la fiche lot | **Livré en partie** : restent propriétaires, immeubles, fiche lot complète, pièces jointes, import de bail par IA |
| 4 | Échéancier, paiements, quittances et reçus PDF, tableau de pointage | **Livré en partie** : restent l'avis d'échéance PDF, l'envoi par e-mail et la génération planifiée |
| 5 | Dépenses, révision (unitaire et en masse), régularisation, indices | **Livré en partie** : restent la mise à jour automatique des indices, les indices ILC et ILAT, l'IRL de Corse et d'outre-mer, les charges d'immeuble, la dépense par photo |
| 6 | Relances d'impayés (trois niveaux, lettres PDF), départ du locataire (retenues, décompte de sortie, restitution du dépôt), espace locataire par lien personnel, modèles de courriers personnalisés | **En grande partie livré**, envoi par e-mail compris (quittance, reçu, relance) : restent l'état des lieux (lien Constatio), la signature et les envois automatiques |
| 6 bis | Liaison Signabail et Constatio (webhooks signés, lien de passage) | À faire, avec des évolutions dans ces deux dépôts |
| 7 | Rapports et fiscalité, exports | **Commencé** : bilan annuel par logement, aide à la déclaration (micro-foncier, réel 2044, micro-BIC), export des écritures en CSV. Restent : SCI et indivision, export FEC, récapitulatif PDF |
| 8 | Abonnement Stripe, essai | À faire |
| 9 | Pro : mandats, honoraires, CRG, reversements | **Livré en partie** : restent le quittancement en masse, les acomptes, les honoraires par lot, l'envoi du CRG au propriétaire |
| 10 | Banque : SEPA (prélèvements et virements XML) | **Livré en partie** : restent DSP2, CAMT, EBICS, rapprochement, pointe de trésorerie, double validation |
| 11 | Pro : fournisseurs, pile de factures, doublons, blocage si débiteur | À faire |
| 12 | Pro : GLI pour compte (contrat, adhésions, cotisation mensuelle, paiement) | **Livré en partie** : restent sinistres, PNO, vacance locative, répartition d'immeuble, contentieux, FEC |
| 13 | Espace propriétaire, publipostage, recommandé électronique, facturation électronique | À faire |
| 14 | Reprise de données (ancien logiciel d'agence, CSV), passerelle « confier ma gestion » | À faire |

Par rapport au plan d'origine : l'espace locataire avance du lot 13 au lot 6, la limite de lots est en place
dès le lot 1 (le paiement reste au lot 8), et la liaison avec Signabail et Constatio a son propre lot.

## 8. Points à trancher

1. Tarifs des offres Plus et Pro (aujourd'hui « Tarif à venir » : le prix se lit dans la table `plans`).
2. Nom : **Quittancio** (retenu le 27/11/2026). Reste à réserver les noms de domaine et à vérifier la marque à l'INPI.
3. Rôle de l'édition Pro face à LOCADYS : produit pour d'autres agences, ou futur remplaçant de LOCADYS chez LOTIER.
4. Projet Supabase de production (région UE) : aucun n'a été créé.
