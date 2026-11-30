# Lots 1 et 2 — arborescence, schéma, tests

## Arborescence

```
supabase/migrations/   20261127000001_socle.sql · 20261127000002_grand_livre.sql
supabase/tests/        00_stub_supabase.sql · 01_outils.sql · 10_socle.sql · 20_grand_livre.sql · run.sh
dev/                   pile-locale.sh (Postgres Supabase, GoTrue, PostgREST, Kong) · kong.yml
src/lib/               produit · argent · types · droits · offres · erreurs · a-faire · session
                       actions-compte · actions-biens · supabase/serveur · __tests__/regles.test.ts
src/components/        ui (Bouton, Carte, Partie, Plaque, Signature, Champ avec aide, Etat, Message) · logements (Registre, Places) · formulaires · navigation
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
| Règles SQL de la marque | `npm run test:sql` | 22 : réservé au Pro, propriétaire seul, formats refusés, cloisonnement, fin d'essai, journal |
| Règles TypeScript | `npm test` | 24 : montants, rôles, quota, essai, erreurs, liste « À faire », contraste et mentions légales |
| Bout en bout | `npm run test:e2e` | 4 parcours : particulier jusqu'au blocage du 3e lot, agence à l'essai, téléphone, accès refusé sans connexion |

## Charte « Signature »

Direction choisie par l'éditeur le 27/11/2026 parmi trois maquettes ; elle découle du logo.

- Une seule famille de caractères, l'Outfit : ronde et géométrique comme les lettres du logo.
- Deux couleurs du logo : le marine `#011331` (texte) et le bleu `#0476c0` (actions). Le bouton principal porte leur dégradé.
- Boutons en pilule, cartes blanches très arrondies posées sur un fond bleu très pâle `#f3f8fc`.
- Le trait de signature du logo souligne le titre d'ouverture et signe la quittance d'illustration, nulle part ailleurs.
- Vert, rouge et ambre ne servent qu'aux états, en pastilles.
- Chaque logement porte une pastille avec son numéro de voie ; les places de l'offre gratuite se voient (pastilles pleines ou « libre »).
- Pour une agence, sa couleur remplace le bleu et le départ du dégradé.

Les jetons sont dans `src/app/globals.css`, les composants dans `src/components/ui.tsx`.

## Nom et logo

Le produit s'appelle **Quittancio**. Le logo est celui fourni par l'éditeur le 27/11/2026.
Fichiers : `public/logo-quittancio.webp` (le mot seul, pour les en-têtes), `public/logo-quittancio-complet.webp`
(avec la devise et la signature), `src/app/icon.png` (le Q seul, icône du site).
L'encre marine `#011331` et le bleu `#0476c0` de l'interface sont repris du logo.

## Personnalisation des agences

Réservée à l'offre Pro Agence (fonctionnalité `marque_personnalisee`), réglée par le propriétaire du compte dans Paramètres.

| Élément | Règle |
|---|---|
| Couleur | Remplace le bleu sur les boutons, liens et plaques. Refusée si le texte blanc n'y est pas lisible (contraste inférieur à 4,5). |
| Logo | PNG, JPEG ou WebP de 200 Ko au plus (pas de SVG). Remplace le logo en haut de l'espace de l'agence. |
| Informations légales | Société, SIRET, RCS, TVA, carte professionnelle, garant financier, assureur, médiateur, mentions libres. Composées en pied de page, avec seulement ce qui est renseigné. |

Table `organisation_marque` (migration `20261127000003_marque.sql`), vérifications dans `supabase/tests/30_marque.sql` (22).
Erreur `GF004` : fonction non comprise dans l'offre. À la fin de l'essai, la marque reste affichée mais ne se modifie plus.
Reste à faire dans les lots suivants : reprise de la marque sur les documents PDF, les e-mails et les espaces locataire et propriétaire.

## Référencement : moteurs de recherche et assistants

| Élément | Où | Rôle |
|---|---|---|
| Titre, description, lien canonique, Open Graph | `src/app/layout.tsx` et chaque page publique | Une page, une adresse, un résumé |
| Plan du site et consignes aux robots | `src/app/sitemap.ts`, `src/app/robots.ts` | Pages publiques ouvertes à tous les robots, y compris ceux des assistants ; espace de gestion fermé et marqué `noindex` |
| `llms.txt` | `src/app/llms.txt/route.ts` | Présentation factuelle du produit pour les assistants, produite à partir des mêmes sources que les pages |
| Données structurées | `src/components/donnees-structurees.tsx` | `WebSite`, `SoftwareApplication` (seul le prix de l'offre gratuite est publié), `FAQPage`, `Article`, `BreadcrumbList` |
| Questions fréquentes | `src/contenu/faq.ts` | Une seule source pour la page, les données structurées et `llms.txt` |
| Guides | `src/contenu/guides.ts`, `/guides` | Réponse courte en tête, puis le détail. Un guide ne se publie pas sans source officielle datée (test) |

L'adresse du site se règle par `NEXT_PUBLIC_URL_SITE` (par défaut `https://quittancio.fr`).
La page d'accueil décrit le produit tel qu'il sera à l'ouverture (lots 3 à 7) : elle ne doit pas être mise en ligne avant.

## Administration de la plateforme

L'administrateur (l'éditeur) ouvre `/admin` : il voit la liste des comptes (nom, type, offre, nombre de logements et de membres)
et règle leur offre, leur statut et la fin de leur essai. Il ne lit ni les logements, ni les écritures, ni les documents des comptes.
Pour tout autre utilisateur, la page répond « introuvable ».

Désignation, depuis le serveur uniquement (jamais depuis le navigateur, et sans adresse écrite dans le dépôt) :

```sql
select public.admin_designer('adresse@exemple.fr');   -- renvoie « actif » ou « en attente »
select public.admin_retirer('adresse@exemple.fr');
```

Le droit ne s'ouvre qu'à un compte dont l'adresse est confirmée. Désignée avant l'inscription, l'adresse attend :
le droit s'ouvre à la création du compte ou à la confirmation de l'adresse. En local : `ADMIN_EMAIL=… dev/pile-locale.sh start`.
Chaque changement d'offre est tracé dans le journal d'audit au nom de l'administrateur.
Migration `20261127000004_administration.sql`, vérifications dans `supabase/tests/40_admin.sql` (27).

## Lots 3 et 4 : locations et loyers

Écrans : `/locations` (liste et ajout), `/locations/[id]` (loyers, encaissement, paiements, sortie du locataire), `/loyers` (tableau de pointage par année).
Migration `20261127000005_locations_loyers.sql`, vérifications dans `supabase/tests/50_locations_loyers.sql` (62).

| Règle | Où elle est tenue |
|---|---|
| Dépôt de garantie plafonné selon le type de bail (1 mois vide, 2 mois meublé, interdit en mobilité, libre hors habitation) | Base, `private.verifier_bail` |
| Un seul bail actif par logement ; le statut du logement suit son bail | Base |
| Échéances mensuelles, prorata au jour près le premier et le dernier mois, appelées deux semaines à l'avance | Base, `private.generer_echeances_bail` (appelée à l'ouverture des écrans ; la tâche planifiée reste à poser) |
| Paiements imputés sur la dette la plus ancienne, tolérance d'un euro | Vue `echeances_etat` |
| Quittance pour une échéance soldée, reçu pour un paiement partiel | `src/lib/quittance.ts`, PDF dans `src/lib/quittance-pdf.ts` |
| Paiement jamais supprimé : annulé par contrepassation | Base, `public.annuler_paiement` |
| Chaque échéance et chaque paiement écrit au grand livre (411 / 706 / 708 / 512) ; le compte du locataire est son bail | Base |
| Données d'exemple : une location complète avec ses paiements, hors comptabilité | Base, `public.charger_exemple` |

Toute écriture sur ces tables passe par des fonctions ; le navigateur ne fait que lire.
En cas d'erreur de saisie, les formulaires conservent ce qui a été tapé.

## Lot 5 : révision, dépenses, régularisation des charges

Écrans : `/biens/[id]` (fiche du logement, dont la classe du DPE), `/revisions` (révisions à faire, application une à une ou en une fois),
`/depenses`, et deux blocs sur la fiche d'une location (révision du loyer, régularisation des charges).
Migration `20261127000006_revision_charges.sql`, vérifications dans `supabase/tests/60_revision_charges.sql` (57).

| Règle | Détail |
|---|---|
| Formule | nouveau loyer = loyer × IRL du trimestre de référence ÷ IRL du même trimestre de l'année précédente, arrondi au centime |
| Trimestre de référence | Repris du dernier indice publié à l'entrée dans les lieux ; demandé à l'utilisateur s'il est inconnu |
| Délai | Une révision par an ; une année non demandée dans les douze mois est perdue |
| Effet | Jamais rétroactif : seuls les loyers pas encore commencés prennent le nouveau montant |
| Gel | Aucune hausse pour un logement classé F ou G ; DPE non renseigné : pas de gel |
| Hors champ | Bail mobilité (non révisable) ; baux commerciaux et professionnels (indices ILC et ILAT à venir) |
| Indices | Table `indices`, IRL de métropole du 3e trimestre 2024 au 3e trimestre 2026, relevés sur Service-Public.fr ; l'administrateur enregistre les suivants |
| Dépenses | Douze catégories ; quatre sont récupérables auprès du locataire ; annulation par contrepassation |
| Régularisation | Charges récupérables payées sur la période − provisions appelées ; un trop-perçu est crédité au locataire, un complément est appelé ; forfait de charges exclu |

Sources des règles de révision : Service-Public.fr, fiches F1311 et F13723 (consultées le 27/11/2026).

## Édition Pro : mandats et comptes rendus de gestion

Écrans réservés à l'offre Pro : `/mandats` (registre, rattachement des logements), `/crg` (calcul, validation, historique, PDF).
Sur la fiche d'une location : encaissement du dépôt de garantie, à part des loyers.
Migration `20261127000007_mandats_crg.sql`, vérifications dans `supabase/tests/70_crg.sql` (34).

| Règle | Détail |
|---|---|
| Registre des mandats | Numéro continu par agence, jamais modifié ni réutilisé |
| Rattachement | Un logement se rattache à son mandat avant sa première location |
| Comptabilité mandant | Loyer appelé : 411 → 404 (compte du propriétaire, par mandat). Encaissé : banque des fonds mandants 5121. Dépense : 404 → 5121 |
| Dépôt de garantie | Encaissé à part (compte 165) : ne règle aucun loyer, hors assiette des honoraires, hors reversement |
| Honoraires | Pourcentage hors taxes des loyers et charges encaissés sur la période, TVA en sus |
| CRG | Encaissements − honoraires TTC − dépenses payées = net à reverser. Mandat débiteur : rien n'est reversé |
| Validation | Écritures d'honoraires (7061, 44571) et de reversement ; détail figé dans le CRG ; une période ne se rend qu'une fois |
| Annulation | Contrepassation ; le numéro n'est pas réutilisé |

À valider avec un comptable de gérance : le sort du dépôt de garantie (conservé par l'agence ici), et le fait que la
régularisation des charges d'un logement sous mandat passe encore par le compte 708.

## Édition Pro : prélèvements et virements SEPA

Écran `/banque` : compte de l'agence et identifiant créancier, préparation des ordres, téléchargement du fichier XML, confirmation.
Sur la fiche d'une location : mandat de prélèvement du locataire. Sur la page des mandats : IBAN du propriétaire.
Migration `20261127000008_sepa.sql`, vérifications dans `supabase/tests/80_sepa.sql` (34) ; règles dans `src/lib/sepa.ts`, `iban.ts`, `chiffrement.ts`.

| Point | Détail |
|---|---|
| Formats | Prélèvements : pain.008.001.02 (SEPA CORE, séquence RCUR). Virements : pain.001.001.03 |
| IBAN | Contrôlés (modulo 97), chiffrés par le serveur (AES-256-GCM, clé `CLE_CHIFFREMENT`) avant d'entrer en base ; l'écran n'en montre que la fin |
| Prélèvements | Pour chaque bail muni d'un mandat actif : le reste dû à la date choisie. Référence de mandat (RUM) attribuée à l'enregistrement |
| Virements | Les reversements des comptes rendus validés, une seule fois chacun |
| Deux temps | Un ordre « à transmettre » n'a rien comptabilisé ; la confirmation enregistre les loyers prélevés. Un rejet s'annule sur la fiche de la location |
| Fichier | Produit à la demande, jamais conservé ; rendu seulement à l'équipe de gestion du compte |

Les fichiers n'ont pas été validés contre le schéma officiel ni testés auprès d'une banque : à faire avec votre banque avant toute utilisation réelle.
La transmission directe (EBICS) et l'import des relevés (CAMT) restent à faire.

## Édition Pro : garantie des loyers impayés (GLI)

Écran `/assurances` : contrat (assureur, numéro, taux), locations couvertes, cotisation du mois, cotisations établies et leur paiement.
Migration `20261127000009_gli.sql`, vérifications dans `supabase/tests/90_gli.sql` (27).

| Règle | Détail |
|---|---|
| Cotisation | Taux du contrat × loyer charges comprises appelé dans le mois, pour chaque bail couvert à la fin du mois |
| Une par mois | Une cotisation par contrat et par mois ; elle s'annule tant qu'elle n'est pas payée |
| Comptabilité | Établie : 404 propriétaire (logement sous mandat) ou 616 (logement de l'agence) → 401 assureur. Payée : 401 → 5121 ou 512, chacun pour sa part |
| Compte rendu de gestion | La cotisation d'un logement sous mandat vient en déduction du net reversé au propriétaire |

Restent à faire : la déclaration et le suivi des sinistres, le bordereau destiné à l'assureur, le virement SEPA de la cotisation.

## Lot 6, première partie : relances d'impayés

Sur la fiche d'une location, bloc « Relances » : la relance à envoyer, sa lettre en PDF, l'historique.
Migration `20261127000010_relances.sql`, vérifications dans `supabase/tests/95_relances.sql` (18), lettres dans `src/lib/relances.ts`.

| Niveau | À partir de | Lettre |
|---|---|---|
| Relance simple | 5 jours de retard | Rappel de loyer |
| Seconde relance | 15 jours | Second rappel de loyer |
| Mise en demeure | 30 jours | Mise en demeure de payer, délai de huit jours |

Le retard se compte depuis le plus ancien loyer impayé. Un niveau ne s'envoie qu'une fois par impayé ; après la mise en demeure,
plus rien n'est proposé. Une relance enregistrée ne se modifie ni ne se supprime. Les délais sont fixes pour l'instant.
Les textes des lettres sont à faire relire avant tout usage contentieux.

## Lot 6, deuxième partie : départ du locataire et espace locataire

Migration `20261127000011_depart_espace.sql`, vérifications `supabase/tests/96_depart_espace.sql` (38).

**Départ.** Il s'ouvre depuis la fiche de la location (date de remise des clés, état des lieux conforme ou non).
Les loyers s'arrêtent à cette date, le dernier au prorata ; un loyer payé d'avance devient un remboursement.
Le délai de restitution du dépôt de garantie est d'un mois si l'état des lieux de sortie est conforme, de deux mois sinon ;
passé ce délai, 10 % du loyer mensuel hors charges s'ajoutent par mois de retard commencé (loi du 6 juillet 1989, art. 22).
Les retenues se saisissent ligne par ligne ; le décompte (dépôt, impayés, retenues, majoration, solde) se lit à l'écran
et en PDF (`/locations/{id}/decompte`). La clôture fige le décompte, passe les écritures et ne s'annule pas.
La page `/departs` range les départs en trois colonnes (en retard, en cours, clôturés) et le tableau de bord rappelle
chaque dépôt à restituer.

**Espace locataire** (offres Plus et Pro). Un lien personnel, sans compte ni mot de passe : `/espace/{jeton}`.
Le jeton n'est montré qu'une fois à sa création ; seule son empreinte est gardée. Créer un nouveau lien ou le désactiver
rend l'ancien inutilisable. Le locataire y voit son solde, ses échéances, et télécharge ses quittances et reçus.
La page est hors index (balise et `robots.txt`) ; une adresse inconnue ou désactivée répond 404.

À valider : formulation du décompte de sortie ; traitement du dépôt de garantie sous mandat lors de la restitution.

## Lot 6, troisième partie : modèles de courriers personnalisés

Migration `20261127000012_modeles_documents.sql`, vérifications `supabase/tests/97_modeles_documents.sql` (18).
Offres Plus et Pro. Page `/modeles`, ouverte depuis les paramètres.

Un compte peut réécrire le titre et le texte de ses trois lettres de relance. Le texte est libre ; une ligne vide
sépare deux paragraphes ; les variables `{{locataire}}`, `{{logement}}`, `{{montant}}`, `{{depuis}}`, `{{bailleur}}`
et `{{date}}` sont remplacées dans chaque lettre. `{{montant}}` est obligatoire et une variable inconnue est refusée
(GF071), à l'écran comme en base. « Revenir au texte d'origine » supprime le modèle du compte.

Une relance enregistrée garde le texte qui avait cours ce jour-là (`relances.modele_titre`, `modele_corps`) :
modifier le modèle ensuite ne réécrit pas une lettre déjà faite. Un compte revenu à l'offre gratuite garde ses
modèles en base, mais ses nouvelles relances reprennent le texte d'origine.

À étendre ensuite aux autres courriers (lettre de révision, décompte de sortie).

## Courriers à la norme AFNOR

Tous les PDF (quittance, reçu, lettre de révision, relance, décompte de sortie, compte rendu de gestion) passent par
`documentEnPdf` et suivent la mise en page de lettre NF Z 11-001 : marges de 20 mm, expéditeur en haut à gauche,
destinataire dans la fenêtre d'une enveloppe DL (bloc à 100 mm du bord gauche et 50 mm du haut), feuille pliée en trois.
Le bloc adresse (`src/lib/adresse-postale.ts`) suit NF Z 10-011 : six lignes au plus, 38 caractères par ligne,
pas de ponctuation dans la voie, code postal et commune en capitales sans accent sur la dernière ligne.

À vérifier : cotes prises de mémoire de la norme, à contrôler sur son texte ou par un essai d'impression sous enveloppe.

## Nouvelle adresse du locataire parti

Migration `20261127000013_adresse_depart.sql`. Sur la fiche du départ, la nouvelle adresse du locataire se saisit et se
corrige, même après la clôture. Le décompte de sortie est adressé là ; sans elle, il porte l'adresse du logement quitté.

## Lot 7, première partie : rapports et aide à la déclaration

Migration `20261127000014_bilan_fiscal.sql`, vérifications `supabase/tests/98_bilan_fiscal.sql` (17). Page `/rapports`.

**Bilan annuel** (`bilan_annuel`). Par logement : loyers encaissés, charges reçues, dépenses par catégorie. Compte ce qui
est encaissé dans l'année, pas ce qui était dû. Chaque paiement est rapproché des loyers qu'il solde, du plus ancien au
plus récent, pour séparer le loyer des charges ; un trop-perçu compte comme loyer payé d'avance. Paiements annulés et
dépôts de garantie exclus. Les dépenses sans logement sont montrées à part et n'entrent pas dans les calculs.

**Aide à la déclaration** (`src/lib/fiscal.ts`).
- Location nue : micro-foncier (abattement, si les loyers ne dépassent pas le plafond) comparé au régime réel, présenté
  par ligne de la déclaration 2044 (211, 221, 222, 223, 224, 227, 229, 250). Le régime au revenu imposable le plus bas
  est signalé, à titre indicatif.
- Location meublée : recettes charges comprises, micro-BIC ; le régime réel est renvoyé à un expert-comptable.
- Seuils et abattements en table `parametres_fiscaux`, datés par année de revenus.

**Export comptable** (offres Plus et Pro) : `/rapports/export?annee=` donne les écritures validées en CSV
(point-virgule, virgule décimale).

À VALIDER PAR UN FISCALISTE : seuils, abattements et numéros de ligne repris de mémoire ; règle de rattachement d'un
logement au meublé (type du bail en cours dans l'année) ; traitement des régularisations de charges.

## Envoi des documents par e-mail

Migration `20261127000015_envois_emails.sql`, vérifications `supabase/tests/99_envois_emails.sql` (14).

Sur la fiche d'une location, le bloc « Envoyer par e-mail » fait partir une quittance, un reçu ou une lettre de relance
en pièce jointe PDF. Le message part de la boîte du produit, au nom du bailleur (« Nom via Quittancio ») ; l'adresse de
réponse est celle du bailleur. Chaque tentative, réussie ou non, laisse une trace (`envois_emails`) qui ne se modifie
ni ne se supprime ; les cinq dernières s'affichent sur la fiche.

**Réglage** (variables d'environnement, jamais dans le dépôt) : `SMTP_UTILISATEUR` (l'adresse de la boîte),
`SMTP_MOT_DE_PASSE`, et au besoin `SMTP_HOTE` (défaut `smtp.hostinger.com`), `SMTP_PORT` (défaut 465, connexion
chiffrée) et `COURRIEL_EXPEDITEUR`. Sans ce réglage, l'envoi est refusé avec un message clair. En développement,
`COURRIELS_DOSSIER` dépose les messages dans un dossier au lieu de les envoyer : c'est ce que vérifient les parcours.

**À faire à la mise en ligne** : régler SPF, DKIM et DMARC du domaine chez Hostinger, sans quoi les messages finissent
en indésirables ; brancher aussi les e-mails de connexion de Supabase (confirmation, mot de passe oublié) sur ce SMTP.

Restent : envois automatiques (offre Plus), envoi du décompte de sortie, de la lettre de révision et du lien de l'espace
locataire.

## Relances : quatre niveaux et envoi automatique

Migration `20261127000016_relances_auto.sql`, vérifications dans `supabase/tests/95_relances.sql` (38).
Remplace le calendrier à trois niveaux décrit plus haut.

| Jour | Relance | Envoi |
|---|---|---|
| J+6 | Relance simple | e-mail |
| J+12 | Seconde relance | e-mail |
| J+15 | Dernier rappel avant mise en demeure | e-mail |
| J+30 | Mise en demeure | lettre recommandée avec avis de réception |

Les jours se comptent depuis l'échéance du plus ancien loyer impayé. Ces délais sont une pratique de gestion, pas une
règle de loi : ils vivent dans la table `relances_niveaux`. Un niveau ne part qu'une fois par impayé.

**Envoi automatique** (offres Plus et Pro, option du compte dans Paramètres, désactivée par défaut). Chaque jour, le
serveur enregistre la relance due et l'envoie par e-mail au locataire (niveaux 1 à 3), avec la lettre en pièce jointe
et une trace de l'envoi. Un locataire sans adresse e-mail n'est pas relancé par e-mail : la lettre reste à télécharger.
La mise en demeure ne part pas par e-mail : elle est envoyée au bailleur, prête à imprimer, et la fiche de la location
attend la date de dépôt et le numéro du recommandé (`relances_recommandes`).

**Mise en service.** Le passage est la route `POST /api/cron/relances`, à appeler une fois par jour (planificateur de
l'hébergeur) avec l'en-tête `Authorization: Bearer <CRON_SECRET>`. Elle demande deux variables d'environnement,
serveur uniquement : `CRON_SECRET` et `SUPABASE_SERVICE_ROLE_KEY`. Sans elles, la route répond 404.

À valider : textes du dernier rappel et de la mise en demeure ; envoi du recommandé par un service en ligne (lettre
recommandée électronique) au lieu de l'impression.

## Offre gratuite : limite réglable, modèles de lettres ouverts à tous

Migration `20261127000017_offre_gratuite.sql` (décisions du dirigeant du 29 novembre 2026).

- **Modèles de lettres** : la personnalisation des lettres de relance fait désormais partie de l'offre gratuite.
- **Nombre de logements gratuits** : il se règle dans l'administration (`/admin`, carte « Offre gratuite »), entre 1 et
  50. La valeur vit dans `plans.lots_max` ; le changement vaut aussitôt pour tous les comptes gratuits et sur les pages
  publiques (accueil, questions fréquentes, `llms.txt`, données structurées), qui la lisent à chaque visite.
  Baisser la limite ne retire aucun logement : un compte qui la dépasse garde les siens, sans pouvoir en ajouter.
  Chaque changement est tracé dans `admin_journal` (qui, quand, avant, après).

## Préparation du lancement (29 novembre 2026)

- **Compte** : mot de passe oublié (`/mot-de-passe-oublie`), arrivée des liens reçus par e-mail (`/auth/retour`, empreinte
  à usage unique), changement de mot de passe, acceptation des conditions à l'inscription (date gardée avec le compte).
- **Pages légales** : `/mentions-legales`, `/conditions`, `/confidentialite`. L'identité de l'éditeur et de l'hébergeur
  vient de variables d'environnement (`src/contenu/editeur.ts`). Textes en projet, à faire relire par un avocat.
- **Données personnelles** : export complet du compte en JSON depuis les paramètres (titulaire seulement).
- **Locataire** : nom, e-mail et téléphone se corrigent depuis la fiche de la location.
- **Sécurité** : en-têtes (politique de contenu, HSTS, anti-cadre), page introuvable et page d'erreur sans détail technique.
- **Exploitation** : `Dockerfile` (serveur autonome), `/api/sante`, `npm run verifier:lancement`, modèles d'e-mails de
  connexion dans `deploiement/emails/`. Marche à suivre complète : `docs/mise-en-ligne.md`.

## Rapprochement bancaire par import de relevé

Migration `20261127000018_rapprochement.sql`, vérifications `supabase/tests/99_rapprochement.sql` (28). Page
`/rapprochement`, ouverte à toutes les offres, sans prestataire ni abonnement.

- **Import** : le bailleur dépose le relevé téléchargé sur le site de sa banque (CSV, OFX ou CAMT.053). Le serveur le lit
  (`src/lib/releve.ts` : séparateur et colonnes reconnus tout seuls, encodage UTF-8 ou Windows-1252, montants et dates à
  la française ou à l'anglaise). Seules les entrées d'argent sont gardées ; le fichier n'est pas conservé. Limites :
  2 Mo, 5 000 entrées.
- **Doublons** : chaque entrée porte une empreinte (date, montant, libellé, rang le même jour). Un relevé déposé deux fois,
  ou deux relevés qui se recouvrent, n'ajoutent rien ; deux virements identiques le même jour restent deux lignes.
- **Propositions** : pour chaque entrée, la location la plus probable. « Correspondance sûre » : le nom du locataire figure
  dans le libellé et la somme est un loyer ou le solde dû. « Le nom correspond » ou « le montant correspond » : à confirmer.
  En cas d'homonymes ou de montants identiques, rien n'est proposé. Un bouton valide d'un clic toutes les correspondances sûres.
- **Rapprochement** : enregistre le paiement et son écriture comme une saisie à la main, avec la ligne du relevé en note.
  Une entrée sans rapport s'ignore et se reprend. Si le paiement est annulé, l'entrée redevient « à traiter ».
- **Tableau de bord** : une tâche rappelle les entrées à rapprocher.

Pas de synchronisation automatique avec la banque : elle suppose un prestataire agréé et un coût par compte connecté.
À tester sur de vrais exports (chaque banque a ses colonnes) : les formats CSV vus à ce jour sont ceux de la plupart des banques
françaises, mais seuls des fichiers de test ont été essayés.

## Corriger une erreur de saisie

Sur la fiche d'une location sans aucun paiement, « Supprimer cette location pour la saisir à nouveau » (avec case de
confirmation) efface la location, ses loyers appelés (contrepassés en comptabilité) et ses relances ; le logement redevient
libre. Dès qu'un paiement existe, la suppression est refusée : la location se termine par le départ du locataire.

### Rapprochement : ce qui vient de Collab (LOCADYS)

L'outil d'import bancaire de Collab (`src/lib/rapprochement.ts`, `montant-releve.ts`, `comptaImport.ts`) a servi de référence.
Repris, avec leurs tests :
- **Lecture des montants** : un séparateur seul est décimal, le dernier séparateur est la virgule décimale, et plus de deux
  décimales ne se devinent pas (la ligne est signalée comme illisible). Un export au point décimal (« 750.00 ») ne devient
  jamais 75 000 € (incident de Collab, contrôle du 8 septembre 2026).
- **Format QIF**, en plus de CSV, OFX et CAMT.053.
- **Alerte de doublon** : si le même loyer (même somme, trois jours près) a déjà été saisi à la main sur la location, le
  rapprochement est refusé tant que le bailleur ne coche pas « C'est un autre paiement ». Ces entrées ne partent jamais dans
  le lot des correspondances sûres.
- **Lignes illisibles** : le nombre de lignes du fichier qui n'ont pas pu être lues est affiché après l'import.

Non repris, volontairement : la synchronisation automatique DSP2 (Enable Banking), qui est un service payant ; le filtre par
IBAN du compte de gestion (un bailleur dépose le relevé de son seul compte) ; la création automatique des encaissements
sans validation (Collab la garde désactivée par défaut : ici, rien ne s'enregistre sans clic).

## Synchronisation bancaire automatique (open banking)

Migration `20261127000020_synchro_bancaire.sql`, vérifications `supabase/tests/99_synchro_bancaire.sql` (28). Section
« Synchronisation automatique de votre banque » de la page `/rapprochement`.

**Vérifié contre la documentation officielle** (spécification OpenAPI et FAQ d'Enable Banking, lues le 29 novembre 2026) :
jeton RS256, corps de `/auth` et `/sessions`, forme des opérations, états `BOOK` et `PDNG`. Quatre points corrigés d'après elle :
la durée du consentement est fixée par la banque (`maximum_consent_validity`, 180 jours pour la plupart ; plus de 90 jours en dur) ;
une lecture déclenchée par le bailleur transmet ses en-têtes (« PSU »), ce qui évite la limite de lectures en arrière-plan
(souvent 4 par jour), alors que la lecture de nuit n'en transmet aucun ; l'identifiant d'une opération est sa référence
(`entry_reference`, jointe à l'identifiant stable du compte) et non plus date + montant + libellé ; un consentement retiré ou
expiré est reconnu à son code d'erreur, avec un message clair qui ne reprend jamais le texte de la banque.

**Principe** (le même que dans Collab, `enable-banking.ts`) : l'agrégateur agréé Enable Banking lit le compte du bailleur
après un consentement DSP2 donné sur le site de sa banque. Lecture seule : aucun mouvement n'est possible.
1. Le bailleur choisit sa banque (liste de l'agrégateur, vérifiée côté serveur) ; un jeton à usage unique, valable une
   demi-heure, relie le retour de la banque à sa demande (`/api/banque/retour`).
2. Le serveur échange le code contre l'accès aux comptes (seuls l'identifiant du compte et les quatre derniers chiffres de
   l'IBAN sont gardés) et lit les 90 derniers jours (au-delà, beaucoup de banques refusent après la première heure).
3. Chaque nuit (`POST /api/cron/banque`, secret `CRON_SECRET`), et à la demande (« Lire maintenant »), les nouvelles
   entrées d'argent arrivent dans les mêmes relevés que l'import de fichier, avec le même dédoublonnage. Seuls les crédits
   comptabilisés sont lus ; une opération « en attente » est attendue.
4. Le bailleur rapproche comme d'habitude : rien ne s'enregistre sans son clic. Le même virement lu par deux sources
   (fichier puis banque) est signalé comme doublon probable.
5. Le consentement dure ce que la banque autorise (six mois au plus) : un rappel apparaît sur le tableau de bord 14 jours avant, et à l'expiration la lecture
   s'arrête avec un message clair. Un compte en échec n'empêche pas les autres ; la date de dernière réussite n'avance que
   si tout a réussi (leçon de l'audit de Collab du 5 octobre 2026).

**Coût.** Réservée aux offres qui comprennent `synchro_bancaire` (Plus et Pro). Sans les identifiants de l'agrégateur sur
le serveur (`ENABLE_BANKING_APP_ID`, `ENABLE_BANKING_CLE_PRIVEE`), la fonction n'est pas proposée et aucun appel n'est fait :
elle ne coûte donc rien tant que le contrat n'est pas signé. Le mode gratuit d'Enable Banking ne couvre que les comptes
du titulaire de l'application ; pour que des clients connectent les leurs, un contrat à facturation au volume (avec minimum
mensuel) est nécessaire. LOTIER en a déjà un pour Collab : l'étendre à Quittancio est une décision commerciale.

**Mise en service** : voir `docs/mise-en-ligne.md`. En développement, `dev/pile-locale.sh` écrit des identifiants de test et
les parcours simulent la banque (jamais l'agrégateur réel).

## Parcours du locataire : où payer, avis d'échéance, quittance automatique, lien par e-mail

Migration `20261127000022_parcours_locataire.sql`, vérifications `supabase/tests/99_parcours_locataire.sql` (27).

- **Où payer** (toutes les offres) : Paramètres, « Où vos locataires paient ». Le titulaire et l'IBAN sont enregistrés ; l'IBAN est
  chiffré par le serveur (jamais en clair en base, ni lisible depuis le navigateur). Le locataire le retrouve dans son espace
  (« Pour payer votre loyer », avec la référence à indiquer) et sur son avis d'échéance. Tant qu'il manque, le tableau de bord le demande.
- **Envois automatiques** (offres Plus et Pro, désactivés par défaut) : l'avis d'échéance de 1 à 15 jours avant la date (avec le
  montant restant dû et où virer), et la quittance dès que le loyer est soldé, en pièce jointe. Seules les échéances postérieures à
  l'activation sont concernées. Un locataire sans adresse e-mail est ignoré ; un envoi réussi ne revient jamais ; un échec est
  retenté trois fois ; si l'envoi d'e-mails n'est pas encore réglé sur le serveur, rien n'est tracé et tout partira dès qu'il le sera.
  Chaque envoi est tracé sur la fiche de la location.
- **Lien de l'espace par e-mail** : à la création du lien, une case l'envoie directement au locataire (le lien n'étant visible qu'une fois).
- **Un seul passage de nuit** : `POST /api/cron/quotidien` lit les banques, envoie les quittances et les avis, puis les relances ;
  chaque étape est indépendante. Les routes `/api/cron/relances` et `/api/cron/banque` restent disponibles.
- **Affichage sur téléphone** : un contrôle de bout en bout vérifie que dix écrans ne débordent pas de la largeur (il a révélé un
  défaut sur la page « Loyers », corrigé).

## La quittance, de bout en bout

Un contrôle de bout en bout suit tout le chemin jusqu'à la quittance et en relit le PDF mot à mot : inscription, logement,
location, adresse du bailleur, compte où payer, lien envoyé au locataire, paiement, quittance et avis automatiques, puis
le texte du PDF (qui délivre, à qui, la somme, le détail loyer et charges, la période, l'adresse du bailleur).
**Identité du bailleur** : Paramètres, « Le bailleur sur vos quittances » (toutes les offres), nom et adresse complète ;
tant qu'elle manque, le tableau de bord le demande, car une quittance doit identifier celui qui la délivre
(loi du 6 juillet 1989, art. 21).

## Espace de documents : PDF légers uniquement

Migration `20261127000023_documents.sql`, vérifications `supabase/tests/99_documents.sql` (31). Page `/documents`, et rubrique
« Documents de la location » sur la fiche d'une location.

- **PDF seulement**, 2 Mo au plus par fichier : l'en-tête est vérifié (un fichier nommé .pdf qui n'en est pas un est refusé),
  et les PDF qui portent du contenu actif (JavaScript, lancement, fichier intégré) sont refusés par sécurité.
- **Espace limité par offre** (`plans.stockage_max_octets`) : 10 Mo en gratuit, 100 Mo en Plus, 500 Mo en Pro. L'administration
  règle chaque offre (carte « Espace de documents par offre », `/admin`) ; chaque changement est tracé. Baisser la limite ne
  supprime rien : les comptes qui la dépassent ne peuvent plus déposer. Un dépôt à la fois par compte : l'espace ne peut pas être
  dépassé par deux envois simultanés.
- **Coût maîtrisé** : le contenu est gardé en binaire compact dans une table à part (lister les documents ne lit jamais un
  fichier), et ne se lit que par fonction, après vérification du droit d'accès.
- **Téléchargement sûr** : toujours en pièce jointe, avec `nosniff` et une politique « bac à sable » sans aucune ressource ;
  le document d'un autre compte est introuvable.
- **Types** : bail, état des lieux, assurance, diagnostic, facture ou devis, courrier, autre ; rattachement à une location,
  à un logement ou à rien ; filtre par type.
- **Taille contrôlée dès le choix du fichier** (navigateur) puis par le serveur et par la base ; la limite des actions serveur est
  portée à 3 Mo (elle valait 1 Mo : l'import de relevés de 2 Mo en aurait souffert).
- L'export des données du compte reprend la liste des documents (pas leur contenu).

Non fait : recherche dans le texte des PDF.

## Partage d'un document avec le locataire

Migration `20261127000024_documents_locataire.sql`, vérifications `supabase/tests/99_documents_locataire.sql` (17).
Réservé aux offres qui comprennent l'espace locataire (Plus et Pro).

- Le bailleur choisit, document par document : case « Partager avec le locataire » au dépôt, ou bouton « Partager » / « Retirer le
  partage » sur la page Documents et sur la fiche de la location. **Rien n'est partagé par défaut.** Seul un document rattaché à une
  location peut l'être.
- Le locataire retrouve ces documents dans son espace (« Vos documents ») et les télécharge avec son lien personnel, en pièce
  jointe et en bac à sable.
- **Cloisonnement** : il ne voit que les documents partagés de SA location. Un document non partagé, un partage retiré, le document
  d'une autre location ou un document général répondent « introuvable », même avec le bon identifiant. Un lien révoqué ne donne plus rien.
- **Retrait immédiat**, et chaque changement de partage est tracé (qui, quand, avant, après).
- Le locataire n'est pas prévenu par e-mail quand un document est partagé : il le voit à sa prochaine visite.

## Liaison Signabail et Constatio : le bail signé et l'état des lieux arrivent seuls

Migration `20261127000025_liaison_documents.sql`, vérifications `supabase/tests/99_liaison_documents.sql`. Contrat et mise en
service : `docs/liaison/README.md`. La réception est fonctionnelle et testée ; l'envoi (dépôts Signabail et Constatio) est livré à part.

## Notification du locataire au partage d'un document

Migration `20261127000026_notification_document.sql`, vérifications `supabase/tests/99_notification_document.sql`.

- Au partage d'un document avec un locataire (bouton « Partager avec le locataire »), le locataire reçoit un e-mail qui annonce le document
  (nom, type, logement), sans lien : son lien personnel n'existe en clair qu'au moment où le bailleur l'envoie. Une annonce par document.
- Le partage ne dépend jamais de l'e-mail : un e-mail qui ne part pas n'annule rien. Chaque tentative est tracée (`envois_emails`, nature `document`).
- Les documents qu'une liaison Signabail ou Constatio a partagés toute seule sont annoncés par le passage de nuit (`/api/cron/quotidien`,
  étape « documents ») : sept jours de fenêtre, trois essais au plus.

## Récapitulatif annuel en PDF

Page Rapports : « Télécharger le récapitulatif 2026 ». Route `/rapports/recapitulatif?annee=`, ouverte à toutes les offres, mêmes chiffres que l'écran
(bilan annuel de la base). Contenu : loyers, charges et dépenses, tableau par logement, revenus fonciers (micro-foncier et lignes de la 2044),
location meublée, mention « ne remplace pas un conseil fiscal ». Code : `src/lib/recapitulatif.ts` (calcul pur testé, mise en page PDF).

## Équipe : inviter un collaborateur (offres payantes)

Migration `20261127000027_equipe.sql`, vérifications `supabase/tests/99_equipe.sql` (32). Fonction « Équipe et rôles » (`multi_utilisateurs`) : offres Plus et Pro Agence.

- Paramètres › Équipe : le propriétaire invite une adresse e-mail avec un rôle (gestionnaire, assistant, comptable, lecture seule), change un rôle, retire un membre,
  annule une invitation. Jamais de second propriétaire ni de rôle d'espace en ligne par cette voie.
- Le lien d'invitation est secret, valable sept jours, à usage unique ; seule son empreinte est gardée. Il n'ouvre rien sans la connexion de la personne
  avec l'adresse invitée (confirmée) : le lien ET l'adresse. Tout lien inutilisable reçoit le même message. Une offre qui ne comprend plus l'équipe
  n'accueille plus personne.
- Une personne qui appartient à plusieurs comptes les retrouve dans un menu de l'en-tête (cookie du compte ouvert, sans droit : la base vérifie tout).

## Logo et couleur pour les offres payantes

Migration `20261127000028_identite_visuelle.sql`, vérifications `supabase/tests/99_identite_visuelle.sql` (11). Nouvelle fonction `identite_visuelle` (Plus et Pro) :
couleur générale et logo. Les informations légales d'agence (raison sociale, carte professionnelle, garants, mentions) restent réservées à la Pro
(`marque_personnalisee`) ; la base vérifie l'offre à chaque écriture, selon ce qui change. Paramètres › « Votre logo et votre couleur » (Plus) ou
« Personnalisation de l'agence » (Pro, qui comprend le même bloc). La couleur habille l'espace et les PDF ; le logo remplace celui de l'en-tête.

## Logo sur les PDF

Le logo choisi dans Paramètres (offres Plus et Pro) figure sur les quittances, relances, décomptes, lettres de révision, CRG et le récapitulatif annuel, envoyés
par e-mail ou téléchargés. Lettre : au-dessus du nom de l'expéditeur, sans toucher à la fenêtre d'enveloppe. Récapitulatif : sur une pastille blanche du bandeau.
`src/lib/logo-pdf.ts` : PNG et JPEG directement, WebP converti en PNG (`sharp`) ; un logo illisible n'empêche jamais le document de sortir.
Quittance du locataire (lien) : logo lu à part par `espace_logo(jeton)` (migration `20261127000029_logo_espace.sql`, 5 vérifications), car trop lourd pour l'espace.

## Photos, carnet d'adresses, travaux et interventions

- **Photos** : l'espace de documents accepte une photo (JPEG, PNG, WebP, 12 Mo avant réduction) en plus des PDF. Elle est redressée, réduite à 1 600 px, privée de ses
  métadonnées (position GPS) et transformée en PDF d'une page, puis suit le contrôle habituel (2 Mo, espace de l'offre). `src/lib/photo-pdf.ts`.
- **Carnet d'adresses** (`/carnet`) et **travaux et interventions** (`/travaux`, fiche `/travaux/[id]`) : migration `20261127000030_travaux_carnet.sql`, 22 vérifications
  (`supabase/tests/99_travaux_carnet.sql`). Toutes les offres. Une intervention tient à un logement (et peut citer un contact du carnet), a un état (à faire, en cours,
  terminée, annulée), des dates et un coût ; ses photos et factures sont rangées dans l'espace de documents, au logement, et rattachées à la fiche.

## Révision par l'ILC (baux commerciaux)

Migration `20261127000031_revision_ilc.sql`, vérifications `supabase/tests/99_revision_ilc.sql` (8). Un bail commercial se révise par l'ILC (même calcul que l'IRL ; pas de gel
des loyers F et G, propre au logement). La révision garde son indice (`revisions.indice_code`) et la lettre le cite. **Aucune valeur d'ILC n'est préremplie** : l'administration
saisit chaque indice publié par l'Insee (Administration › Indices de révision des loyers), recopié de la publication officielle. Tant qu'il manque, l'écran le dit et ne calcule rien.
Baux professionnels (ILAT) : toujours à venir.

## Bail : connexion avec Signabail

Fiche d'une location › Le bail : bloc « Bail et signature électronique ». Quittancio ne rédige pas de bail : il se fait et se signe chez Signabail, puis revient tout seul dans les
documents de la location (liaison, voir `docs/liaison/README.md`). Le bouton « Faire le bail avec Signabail » apparaît si `SIGNABAIL_URL` (adresse https) est réglée sur le serveur ;
un rappel invite à activer la liaison dans Paramètres. Une location qui a déjà un bail rangé affiche cela à la place. Le bouton ouvre Signabail tel quel : aucune donnée du
locataire ne part dans l'adresse.

## Rentabilité des biens

Migration `20261127000032_prix_achat.sql` : prix d'achat (frais compris) et date d'achat sur la fiche du logement, facultatifs. Rapports › « Rentabilité de vos biens » : brute (loyers de l'année hors
charges ÷ prix) et nette (moins les dépenses à la charge du propriétaire), en dixièmes de pour cent, calculées sur des entiers (`src/lib/rentabilite.ts`). Un indicateur, pas un conseil financier.

## Tâches et échéances

Migration `20261127000033_rappels.sql`, vérifications `supabase/tests/99_rappels.sql` (14). Page `/taches` (menu « Tâches ») : une tâche, une échéance, un logement facultatif, une répétition (mensuelle,
trimestrielle, annuelle : en cochant, la suivante est créée par la base à la date suivante). Les tâches en retard ou à moins de sept jours apparaissent sur le tableau de bord (cinq au plus).

## Demandes de réparation du locataire

Migration `20261127000034_demandes_locataire.sql`, vérifications `supabase/tests/99_demandes_locataire.sql` (18). Depuis son espace (lien personnel, sans compte), le locataire décrit un problème :
cela crée une intervention « demande » (origine locataire) rattachée à sa location. Le bailleur la voit dans Travaux et sur le tableau de bord, l'accepte (« à faire ») ou la refuse ; le locataire suit
l'état en mots simples (envoyée, prise en compte, en cours, terminée, non retenue), sans voir coût ni prestataire. Texte seulement ; 3 demandes par jour et 10 en attente au plus par location ;
titre et détail bornés et nettoyés par la base ; un lien invalide ou révoqué reçoit toujours la même réponse.

## Espace en ligne du propriétaire (offre Pro Agence)

Migration `20261127000036_espace_proprietaire.sql`, vérifications `supabase/tests/99_espace_proprietaire.sql` (20). Mandats › « Espace en ligne du propriétaire » : l'agence crée un lien personnel
par propriétaire (envoyé par e-mail si l'adresse est connue, sinon à transmettre ; un nouveau lien remplace l'ancien ; révocable d'un clic ; seule l'empreinte est gardée). Le propriétaire, sans compte,
ouvre `/proprietaire/<lien>` : ses mandats, ses logements (locataire, loyer, dernier loyer payé, en attente ou en retard) et ses comptes rendus de gestion validés, téléchargeables en PDF au logo de l'agence.
Cloisonné par propriétaire ; une agence qui quitte l'offre Pro ferme les espaces. Les fonctions « plusieurs bailleurs », « répartition d'immeuble » et « contentieux », annoncées sans exister,
ont été retirées des offres (`20261127000035_retirer_fonctions_absentes.sql`).

## Immeubles

Migration `20261127000037_immeubles.sql`, vérifications `supabase/tests/99_immeubles.sql` (14). Page `/immeubles` (bouton sur la page Biens) : un immeuble (nom, adresse, notes) regroupe des logements ; il affiche le nombre
de logements, de loués, de vacants et les loyers mensuels hors charges (`src/lib/immeubles.ts`, calcul sur entiers, un logement n'est compté loué qu'une fois). Un logement se rattache depuis la liste de l'immeuble
ou sa propre fiche, et peut être détaché ; supprimer un immeuble garde ses logements. Toutes les offres ; cloisonné par compte (la base refuse l'immeuble d'un autre compte).

## Candidats locataires

Migration `20261127000038_candidats.sql`, vérifications `supabase/tests/99_candidats.sql` (15). Page `/candidats` (bouton sur la page Biens) : un candidat est rattaché à un logement et avance par statuts (nouveau, visite prévue,
dossier reçu, retenu, refusé) ; contact en un appui (appeler, écrire), revenus déclarés, date de visite, notes ; « Créer la location » pour un candidat retenu. Données minimales : aucune pièce d'identité ni justificatif
n'est conservé ; un candidat s'efface à tout moment et ses données sont supprimées (droit à l'effacement). Toutes les offres ; cloisonné par compte ; le lecteur consulte sans modifier.

## Messagerie avec les locataires

Migration `20261127000039_messages_locataires.sql`, vérifications `supabase/tests/99_messages_locataires.sql` (16). Fiche d'une location › « Écrire au locataire » : un objet et un message, envoyés par e-mail au nom du bailleur
(un message séparé par destinataire choisi parmi les locataires ayant une adresse), avec réponse dans la messagerie du bailleur (Reply-To). Historique des dix derniers messages avec leur texte. Chaque envoi est tracé
(`messages_locataires`, immuable) ; la base refuse une adresse qui n'est pas celle d'un locataire de la location, et limite à 20 messages par location et par jour. Pas de boîte de réception dans Quittancio :
les réponses arrivent dans la boîte habituelle. L'envoi réel suppose le SMTP de `bonjour@` réglé sur le serveur.

## Colocation (partie 1)

- Un bail peut compter jusqu'à six locataires (`bail_parties`). Fonctions : `ajouter_colocataire`, `retirer_colocataire`, `regler_quotes_parts` (migration 40).
- Répartition facultative, en points de base (10 000 = 100 %). Sans répartition : solidaire.
- Ajouter ou retirer un colocataire efface la répartition (à ressaisir).
- Calcul des parts : `src/lib/colocation.ts` (`repartirMontant`, plus fort reste, somme exacte au centime).
- Limites : les paiements restent au niveau du bail ; le lien de l'espace locataire est partagé.
- À venir (partie 2) : quittance par colocataire, envois automatiques à chacun.

## Colocation (partie 2)

- Quittance par colocataire : `/locations/<id>/document/<échéance>?locataire=<id>`, seulement si une répartition est réglée et l'échéance soldée (loyer et charges partagés séparément, au centime).
- Envois automatiques : un e-mail par colocataire ayant une adresse, avec sa part si la répartition existe, le montant entier sinon (solidaire). Une ligne de trace par destinataire. Bail à un seul locataire : comportement inchangé.
- Limite : si un destinataire reçoit son courriel et un autre échoue, l'envoi n'est pas retenté (la base voit un envoi réussi).

## Alerte « un paiement est arrivé »

Migration `20261127000041_alerte_paiement.sql`, vérifications `supabase/tests/99_alerte_paiement.sql` (9). Toutes les offres, active par défaut, désactivable dans Paramètres, « Alertes ».
Le passage de nuit (`/api/cron/quotidien`, étape `paiements`) envoie au titulaire du compte UN message par nuit listant les paiements enregistrés depuis (saisie, rapprochement, banque).
Un paiement n'est marqué annoncé qu'après l'envoi réussi ; les paiements existants avant la migration sont réputés annoncés (aucun message rétroactif).

## Automatismes de nuit (retard, rapprochement, révision, envois)

Migration `20261127000042_automatisations.sql`, vérifications `supabase/tests/99_automatisations.sql` (25). Réglages : Paramètres, « Alertes et automatismes ».
- **Alerte de retard** (active par défaut) : un message par nuit, une seule fois par échéance ; les retards existants à la migration ne sont pas annoncés.
- **Rapprochement automatique** (désactivé par défaut) : seulement nom du locataire dans le libellé ET somme exacte du loyer ou du solde ; la base refuse au doute (paiement semblable, même somme à ±3 jours dans un autre relevé). Annulable ; une entrée libérée n'est jamais reprise.
- **Révision automatique** (Plus et Pro, désactivée par défaut) : indice publié, clause, pas de gel ; le titulaire est prévenu, la lettre part aux locataires. Sinon la révision reste à la main.
- **Envoi à la main** de la lettre de révision et du décompte de sortie depuis la fiche de location.
- Mécanisme : les fonctions de nuit agissent « au nom du titulaire » (`private.agir_comme_proprietaire`, clé de service seulement) pour réutiliser les fonctions métier ; les lignes créées sont marquées `automatique`.

## Courriers, CAF, réglages et administration

- **Attestation de loyer CAF/MSA** : `/locations/<id>/attestation-caf` remplit le formulaire officiel Cerfa 10842*07 (`public/caf/`), cases et textes posés aux coordonnées du formulaire. À la demande, **réservée au propriétaire du compte**, jamais envoyée automatiquement. Une copie de test : `CAF_SORTIE=/tmp/x.pdf npx vitest run src/lib/__tests__/attestation-caf.test.ts`. Si la CAF publie une nouvelle version du formulaire, les coordonnées sont à revoir.
- **Congé pour reprise** : `/locations/<id>/reprise` (location vide : préavis 6 mois, art. 15 ; meublée : 3 mois, art. 25-8). Planning date par date, lettre de congé et planning en PDF, ajout des dates aux tâches. Règles et textes dans `src/lib/reprise.ts` (à faire valider par un juriste).
- **Enregistrement automatique** des réglages (Paramètres) : chaque modification s'enregistre en quittant le champ (`Formulaire auto`). Non appliqué aux formulaires qui envoient ou créent quelque chose (invitation, IBAN).
- **Menu à gauche** rangé par rubriques ; **menu Administration** à raccourcis dans l'en-tête pour l'administrateur de la plateforme.

## GLI : marge de l'agence (Pro)

Migration `20261127000043_gli_marge.sql`, vérifications dans `supabase/tests/90_gli.sql`. Le contrat porte une **marge** (points de % du loyer charges comprises). Pour un logement sous mandat : le propriétaire est facturé (taux + marge), l'assureur est payé au taux du contrat, sur un **bordereau mensuel qui n'affiche jamais la marge** (`/assurances/bordereau/<id>`).
La marge est constatée au compte 7062 (créé au premier besoin) et passe des fonds mandants au compte de l'agence au paiement de la cotisation. Le compte rendu de gestion déduit ce que le propriétaire supporte (cotisation + marge). Changer la marge ne touche jamais une cotisation déjà établie ; un logement de l'agence elle-même n'a pas de marge.
**À valider** : régime de TVA de la marge (expert-comptable), statut d'intermédiaire d'assurance et mention des frais au mandat (juriste).

## Nouvelle page d'accueil (pistes A + E + D)

Choisie parmi cinq aperçus (accueil, 29 novembre 2026). Ouverture : titre à police variable dont le mot-clé s'allège sous le curseur (`TitreVivant`), suivi des loyers qui vit (`LoyersEnDirect`), bouton à reflet. Puis trois chapitres avec un téléphone qui change d'écran (`Chapitres`), puis une grille de tuiles aux mouvements discrets (`TuileLumineuse`, animations CSS dans `globals.css`).
Toutes les animations sont coupées avec « réduire les animations » ; les noms et montants sont des exemples marqués comme tels ; aucun chiffre ni avis inventé. Aucun code d'Originkit repris (licence) : seulement des idées de mouvement réécrites.

## Envoi groupé du 25, aide au logement, page « Pour les pros », blog

- **Envoi groupé** (migration 46, `src/lib/envoi-groupe.ts`, `src/lib/appel-loyer.ts`) : le 25 de chaque mois (et jusqu'à la fin du mois si un passage a manqué), un seul PDF par locataire : quittance (ou reçu) du mois qui s'achève, puis appel de loyer du mois suivant avec l'aide CAF/MSA prévisionnelle déduite (dernier montant connu, mis à jour par chaque versement de la CAF enregistré). Option des offres Plus et Pro dans Paramètres ; remplace l'avis et la quittance séparés. Colocation : chacun reçoit sa part.
- **Page « Pour les pros »** (`/pour-les-pros`) : les options de l'offre Pro Agence ; l'accueil est recentré sur les particuliers.
- **Blog** : 13 articles publiés (sources officielles lues le 29/11/2026), 7 gardés en brouillon (sources contradictoires ou lues en résumé : meublés de tourisme, bail commercial, LMNP, SCI, assurance PNO, GLI/caution, encadrement des loyers). Les dates de publication sont celles du jour de rédaction : on n'antidate pas.
- **Compte d'agence** : le bailleur des documents est le propriétaire du logement (mandant) ; le bloc « Le bailleur sur vos quittances » n'apparaît plus.

## Tarif par paliers de logements (offre Plus)

Migration 50 (`paliers_tarifs`) : le prix mensuel TTC de l'offre Plus dépend du nombre de logements (paliers : 3, 5, 10, 15, 20, 30, 40, 50, 60, 70, 80, 90), jusqu'à un prix « logements illimités » de 87 €. Les 2 premiers logements restent gratuits. Lecture publique, aucune écriture depuis le navigateur : les prix se changent dans la table (jamais dans le code). Curseur de prix (`SimulateurPrix`) sur l'accueil (section Offres) et sur la page Abonnement ; `llms.txt` publie la fourchette. Prix TTC : à confirmer.

## Offre Pro : suppléments par option, réglés dans l'administration

Migration 51 : table `options_pro` (supplément mensuel TTC en centimes, 0 = incluse, option désactivable) et paliers `pro` (mêmes que Plus au départ, modifiables). Administration, rubrique « Offre Pro Agence : suppléments mensuels par option » (enregistrement automatique, via `admin_regler_option_pro`). La page « Pour les pros » affiche le curseur de logements et les options cochables, avec le total mensuel. « Sans durée d'engagement » figure dans la FAQ, le curseur et la page Pro (à reprendre dans les conditions générales quand le paiement sera ouvert).

## Mandats : recherche et fiche · CRG · référence fiscale · reprise Signabail · appels de loyer (2026-11-29)

- **Mandats** : champ de recherche (numéro, nom, e-mail, logement) ; chaque résultat ouvre la fiche `/mandats/[id]` (IBAN, espace en ligne, logements).
- **CRG** : période par défaut = mois en cours ; une période sur plusieurs mois s'écrit en toutes lettres ; alerte quand aucun logement n'est rattaché au mandat (cause d'un compte rendu à zéro).
- **Référence fiscale** du logement (`lots.reference_fiscale`, migration 52), saisie sur la fiche du logement.
- **Reprise complète d'un bail signé avec Signabail** : message v2 avec bloc `reprise` (voir `docs/liaison/README.md`). Le code d'envoi reste à ajouter dans le dépôt Signabail.
- **Appels de loyer** : menu `/appels-de-loyer` (migration 53) : choix du mois, locations cochées, envoi par e-mail (quittance du mois écoulé + appel), aperçu PDF, trace de chaque envoi. Nécessite le SMTP pour l'envoi ; l'aperçu PDF marche sans.

## Stripe : paiement des offres (2026-11-29, migration 57)

- **Parcours** : Offre → curseur de logements → « Payer et activer l'offre » → page de paiement Stripe (abonnement mensuel, prix = paliers en base, TTC) → Stripe prévient `/api/stripe/webhook` (message signé) → l'offre est activée. Changement de palier : prix de l'abonnement modifié chez Stripe, au prorata. Résiliation : arrêt à la fin de la période payée, puis retour à l'offre gratuite (données conservées).
- **À régler (une fois)** : chez Stripe, créer la clé secrète et un webhook vers `https://quittancio.fr/api/stripe/webhook` (événements `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`). Saisir `STRIPE_CLE_SECRETE` et `STRIPE_WEBHOOK_SECRET` dans l'administration (nécessite `SUPABASE_SERVICE_ROLE_KEY` sur le serveur) **ou** comme variables Hostinger de même nom (le webhook a de toute façon besoin de `SUPABASE_SERVICE_ROLE_KEY`).
- Tant que la clé n'est pas réglée, la page Offre garde la « demande » d'offre (rien n'est facturé).
- Pas encore : portail client Stripe (factures, carte), options Pro facturées, TVA automatique.

## Corrections de la campagne de tests, lot A : appels de loyer, trop-perçu, aide au logement (migrations 62 et 63)

- **Appel d'un mois déjà payé** : l'appel déduit ce qui est déjà reçu pour le mois appelé (`montantsAppel` dans `src/lib/appel-loyer.ts`) : à payer = échéance − déjà réglé − aide prévue qui n'est pas encore arrivée, jamais négatif, plus les arriérés. L'aide déjà versée dans le mois n'est pas déduite une seconde fois. Un mois entièrement réglé affiche « Déjà réglé », n'est pas coché par défaut dans « Appels de loyer », et la migration 63 le retire de l'envoi automatique du 25 (la quittance reste disponible sur la fiche de la location). Le PDF dit « période déjà réglée » et annonce l'avance conservée.
- **Quittance d'une période au prorata** : le mois écoulé est cherché sur tout le mois (une échéance qui commence le 29, ou s'arrête le 15, porte aussi sa quittance), à l'aperçu, à l'envoi manuel et à l'envoi du 25 (migration 63). Le courriel nomme la période (« du 29 au 30 novembre 2026 »).
- **Trop-perçu** : un paiement au-delà des loyers appelés reste en solde créditeur (`baux_soldes.solde_cents` négatif). La fiche de la location affiche « Avance de X € », et la vue `echeances_etat` l'impute toute seule sur l'échéance suivante dès qu'elle est générée (paiements affectés au plus ancien loyer dû, inchangé). La page Loyers compte comme « reçus » tout ce qui est encaissé dans l'année (hors dépôt de garantie) ; les rapports, la rentabilité et le bilan annuel comptaient déjà les paiements réels.
- **Quittance et aide au logement** : le payeur est déjà porté par chaque paiement (`paiements.payeur`). Les paiements s'imputant du plus ancien au plus récent, la part de chaque échéance payée par la CAF ou la MSA se déduit du flux des paiements (`src/lib/part-aide.ts`) ; la quittance (ou le reçu) écrit « dont 260,50 € versés par [locataire] et 209,50 € versés par la CAF au titre de l'aide au logement » et détaille les deux parts. Valable pour l'envoi du 25, l'envoi automatique, le téléchargement et le PDF par colocataire (part d'aide répartie). Pas encore : la quittance téléchargée depuis l'espace du locataire.
- **Versement mensuel de l'aide** : la colonne `paiements.aide_mensuelle` (migration 62) décide si un versement CAF/MSA devient l'aide prévue du mois suivant. Case « Versement mensuel de l'aide » dans « Enregistrer un paiement », cochée par défaut. Un versement de rattrapage (case décochée) règle le loyer sans changer la prévision. Appelée sans précision (rapprochement, prélèvement), `enregistrer_paiement` garde le comportement d'origine : vrai pour un payeur CAF.
- **Libellés** : « Quittance du 1er au 15 novembre 2026 » (jamais « de du ») dans la liste « Document à envoyer », sur la fiche et sur l'espace du locataire (`libelleDocument`, `dePeriode` dans `src/lib/dates.ts`).
- **Messages** : les montants cités par les messages d'erreur de la base sont à la française (« 450,00 € », fonction `private.euros_fr`). Un loyer, des charges, un dépôt, un paiement, une aide ou une dépense négatifs répondent « doit être un montant positif » (`messageMontant` dans `src/lib/saisie.ts`).
- **Vérifications** : `supabase/tests/99_corrections_lot_a.sql` et `src/lib/__tests__/corrections-lot-a.test.ts`.

## Corrections de la campagne de tests du 30/11/2026 (lot B)

Migration `20261127000064_depenses_tous_reparties.sql` (lecture seule, aucune table ni colonne), vérifications dans `supabase/tests/99_depenses_tous.sql` (19) et `src/lib/__tests__/corrections-b.test.ts`.

| Point | Règle |
|---|---|
| Intérêts d'emprunt comptés une fois | Cash-flow (Rentabilité) : pour un logement qui a un crédit, les dépenses « Intérêts d'emprunt » ne sont pas retirées une seconde fois (la mensualité les contient) ; le total ignoré est indiqué sous le tableau. Rapports et PDF, ligne 250 de la 2044 : intérêts du tableau d'amortissement de l'année + assurance de l'emprunteur, sauf si des intérêts réels ont été saisis pour ce logement (ils priment, jamais additionnés) ; la source est écrite dans le libellé de la ligne. |
| Dépense « Tous » | Répartie à la lecture, la ligne saisie n'est jamais réécrite. Logements concernés : en gestion (vacant ou loué), hors exemples, déjà achetés à la date de la dépense. Clé : prorata du prix d'achat si tous l'ont, sinon de la surface si tous l'ont, sinon parts égales. Centimes entiers : parts arrondies vers le bas, reste au premier logement (désignation puis identifiant). Sans logement concerné, la dépense reste « sans logement précisé ». Fonctions : `public.bilan_annuel_complet` (Rapports, PDF, 2044, rentabilité) et `public.depenses_reparties` (cash-flow mensuel) ; `bilan_annuel` est inchangée et sert de repli tant que la migration n'est pas appliquée. |
| Rentabilité brute | Quand le logement n'a pas été loué toute l'année : « sur X mois de location » (ou « moins d'un mois ») à côté du chiffre réel, et rentabilité brute annualisée = douze loyers du bail (hors charges) ÷ prix d'achat. |
| Pluriel de la ligne 222 | « 1 local », « 2 locaux ». |
| Logements vendus ou sortis de gestion | Retirés du menu de saisie des dépenses et du filtre de la Rentabilité (le logement ouvert par son adresse reste affichable) ; leur historique reste dans les Rapports, le PDF et les dépenses déjà saisies. |
| Page Offre | Le sélecteur de l'offre Plus commence au nombre de logements qui suit la limite de l'offre gratuite (`plans.lots_max`, lue en base) : 3 aujourd'hui. |

## Corrections de la campagne de tests : régularisation des charges et rapprochement bancaire (migrations 66 et 67)

- **Régularisation au prorata (migration 67)** : les charges récupérables de la période régularisée sont proratisées sur ce que le locataire a occupé du logement (mois civils pondérés par jours concernés ÷ jours du mois : 4/12 exactement pour des mois entiers). Cas de référence : bail garage au 1er septembre, provision de 20 €/mois, TEOM de 120 € sur l'année civile : 4/12 de 120 € = 40 €, contre 80 € de provisions, soit 40 € à rendre au locataire. Une période entièrement antérieure au bail est refusée (GF031). Le détail (charges totales, occupation, mois occupés/mois de la période) est conservé avec la régularisation, affiché à l'écran et repris dans le décompte PDF (`/locations/[id]/regularisation/[id]`, bouton « Décompte » dans l'historique). Les régularisations d'avant restent telles quelles. L'envoi par e-mail de ce décompte n'est pas branché : il demanderait d'ajouter une nature d'envoi à `tracer_envoi`.
- **Payé par au rapprochement (migration 66)** : `rapprocher_ligne(ligne, bail, forcer, payeur, mensuel)`. Payeur : locataire (défaut), CAF, MSA, autre ; prérempli CAF/MSA quand le libellé contient CAF, MSA ou « prestations familiales » (mot entier). La MSA s'enregistre avec le payeur « caf » de la base (type à trois valeurs) ; l'organisme exact va dans l'aide de la location et dans la note du paiement.
- **Aide prévue** : mise à jour seulement si la case « Versement mensuel de l'aide » est cochée (par défaut pour CAF/MSA ; à décocher pour un versement de rattrapage). Jamais au-delà de 3 000 € ni pour un versement plus ancien que la dernière mise à jour. `regler_aide_logement` et le déclencheur `retenir_aide` sont appelés tels quels ; leur effet automatique est annulé dans `rapprocher_ligne`, puis la décision est prise explicitement.
- **Suggestions plus souples** : montants attendus du locataire = échéance, solde, échéance − aide prévue, reste dû d'une échéance échue ou en cours (avec ou sans l'aide). Un virement dont le libellé nomme la CAF/MSA et dont le montant égale l'aide prévue d'une seule location est suggéré (« Correspond à l'aide au logement prévue »), sans jamais partir dans le lot des correspondances sûres. Le rapprochement automatique de nuit garde ses règles d'avant (montants simples seulement).
- **Bouton « Un instant… »** : l'action redirige vers une adresse qui change à chaque rapprochement (repère `r`), la liste est revalidée, et le formulaire de chaque entrée a sa clé propre.

## Corrections de la campagne de tests : biens, aide au logement, préavis (2026-11-30)

- **Page Biens** : le menu « Statut » de chaque logement est relié à `id + statut` (clé React). Après un enregistrement ou l'ajout d'un logement, le menu reprend la valeur à jour au lieu d'afficher l'ancienne.
- **Aide au logement** : seuls les baux d'habitation (vide, meublé, mobilité, étudiant) y ouvrent droit (`ouvreDroitAide`, `src/lib/aide-logement.ts`). Pour un garage ou parking, un bail commercial ou professionnel, la fiche de la location n'affiche plus les blocs « Aide au logement (CAF ou MSA) » ni « Attestation de loyer pour la CAF » ; la page « Appels de loyer » et l'envoi groupé (dont celui du 25) ignorent toute aide enregistrée (`aideRetenue`) ; l'enregistrement d'une aide sur un tel bail est refusé côté serveur.
- **Préavis** : un préavis reçu dont la fin n'est pas passée, sur une location active, crée dans « À faire » la tâche « Préavis de [locataire] : fin le JJ/MM, fixer l'état des lieux de sortie » (`src/lib/preavis-a-faire.ts`), « Bientôt » à 7 jours ou moins, avec un lien vers la fiche.
- Tests : `src/lib/__tests__/corrections-d.test.ts` (données fictives). Aucune migration.
