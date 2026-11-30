# Mise en ligne de Quittancio

Ce document est la marche à suivre pour ouvrir le site. Chaque étape dit qui la fait et comment la vérifier.
Aucun secret ne s'écrit ici ni dans le dépôt, qui est public.

## 1. La base de données (Supabase)

1. Créer un projet Supabase en Europe (région Paris ou Francfort). Noter l'adresse du projet, la clé « anon » et la clé
   « service_role ».
2. Appliquer les migrations, dans l'ordre des noms de fichiers de `supabase/migrations/` :
   `supabase link --project-ref <ref>` puis `supabase db push`.
3. Authentication, URL Configuration : « Site URL » = `https://quittancio.fr` ; ajouter `https://quittancio.fr/**` aux
   adresses de redirection.
4. Authentication, Providers, Email : laisser « Confirm email » activé.
5. Authentication, SMTP Settings : brancher la boîte d'envoi (voir étape 3).
6. Authentication, Email Templates : coller `deploiement/emails/confirmation.html` (Confirm signup) et
   `deploiement/emails/mot-de-passe.html` (Reset password).
7. Désigner l'administrateur de la plateforme, une fois son compte créé sur le site, depuis l'éditeur SQL :
   `select public.admin_designer('adresse@de-l-administrateur');`
8. Activer les sauvegardes quotidiennes du projet (offre Pro de Supabase) avant d'accueillir de vrais comptes.

## 2. Le site

Le site est une image Docker (`Dockerfile`). Construction :

    docker build -t quittancio \
      --build-arg NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co \
      --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY=<clé anon> \
      --build-arg NEXT_PUBLIC_URL_SITE=https://quittancio.fr .

Variables à donner au conteneur à l'exécution (liste complète et commentée dans `.env.example`) :

| Groupe | Variables |
|---|---|
| Base | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` |
| Site | `NEXT_PUBLIC_URL_SITE`, `CLE_CHIFFREMENT` (`openssl rand -hex 32`, à ne jamais changer ensuite), `CRON_SECRET` (`openssl rand -hex 32`) |
| E-mails | `SMTP_UTILISATEUR`, `SMTP_MOT_DE_PASSE` (hôte `smtp.hostinger.com`, port 465 par défaut) |
| Pages légales | `HEBERGEUR_NOM`, `HEBERGEUR_ADRESSE` (Hostinger par défaut ; l'éditeur, LOTIER, est déjà renseigné ; `EDITEUR_*` permet de le corriger) |

Contrôle : `npm run verifier:lancement` (dans le même environnement) doit répondre que tout est réglé.
Le conteneur écoute sur le port 3000 ; un serveur frontal (nginx, Caddy ou celui de l'hébergeur) assure le HTTPS.
Contrôle de santé : `GET /api/sante` répond `{"etat":"ok"}` quand le site et la base se parlent.

## 3. Le domaine et les e-mails

1. Faire pointer `quittancio.fr` (et `www`) vers le serveur ; certificat HTTPS.
2. Créer la boîte d'envoi chez Hostinger.
3. Régler SPF, DKIM et DMARC du domaine (hPanel, E-mails, « Authentification du domaine »). Sans eux, les quittances
   et les liens de connexion arrivent en indésirables.
4. Essai : s'inscrire avec une adresse Gmail et une adresse Outlook ; l'e-mail de confirmation doit arriver en boîte
   de réception.

## 3 bis. Clés Stripe et DocuSeal (emplacements prêts, services pas encore branchés)

Les clés se **saisissent dans l'administration de la plateforme** (menu Administration, « Clés API ») : chiffrées par le serveur (AES-256-GCM, `CLE_CHIFFREMENT`, donc à régler d'abord) avant d'aller en base, jamais réaffichées (quatre derniers caractères seulement), journalisées sans leur valeur. À défaut, la variable d'environnement du même nom est lue. Jamais dans le dépôt, qui est public. Les fonctions qui s'en servent (paiement des
offres, signature des documents) restent à construire : tant que les clés manquent, rien n'est proposé.

| Service | Variables | Où les trouver |
|---|---|---|
| Stripe | `STRIPE_CLE_SECRETE`, `STRIPE_WEBHOOK_SECRET` ; facultatives : `NEXT_PUBLIC_STRIPE_CLE_PUBLIQUE`, `STRIPE_PRIX_PLUS`, `STRIPE_PRIX_PRO` | Tableau de bord Stripe, Développeurs, Clés API ; webhook vers `/api/stripe/webhook` |
| DocuSeal | `DOCUSEAL_CLE_API`, `DOCUSEAL_WEBHOOK_SECRET` ; facultative : `DOCUSEAL_URL` (défaut `https://api.docuseal.eu`) | DocuSeal, Paramètres, API ; webhook vers `/api/docuseal/webhook` |

## 4. Les tâches quotidiennes

Programmer UN SEUL appel par jour, le matin (planificateur de l'hébergeur ou cron du serveur). Il lit les banques, envoie les
quittances et les avis d'échéance, puis les relances :

    curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://quittancio.fr/api/cron/quotidien

## 4 bis. La synchronisation bancaire (facultative, payante pour l'éditeur)

Tant que les deux variables ci-dessous ne sont pas réglées, la fonction n'est pas proposée et ne coûte rien.

1. Contrat avec l'agrégateur : Enable Banking facture au volume (nombre de comptes lus par mois, avec un minimum
   mensuel). Le mode gratuit ne permet de relier que les comptes du titulaire de l'application. Contact :
   info@enablebanking.com. LOTIER a déjà un contrat pour Collab.
2. Créer une application Enable Banking pour Quittancio (panneau de contrôle) et y renseigner :
   - l'adresse de retour `https://quittancio.fr/api/banque/retour` ;
   - les liens vers les conditions (`/conditions`) et la politique de confidentialité (`/confidentialite`), et l'adresse e-mail de
     protection des données : l'agrégateur les exige en production, car le client les voit au moment de son consentement ;
   - puis télécharger la clé privée de l'application.
3. Régler `ENABLE_BANKING_APP_ID` et `ENABLE_BANKING_CLE_PRIVEE` (clé PEM, jamais dans le dépôt).
4. Rien de plus à programmer : le passage quotidien de l'étape 4 lit aussi les banques (une seule lecture par nuit : les banques
   limitent souvent à 4 les lectures sans l'utilisateur présent).
5. Essayer d'abord avec le mode « sandbox » de l'agrégateur, puis avec un vrai compte.
6. **Sans contrat, pour tester avec VOS comptes** (vérifié dans la documentation d'Enable Banking le 30 novembre 2026, page « Whitelisting own
   accounts for restricted API usage in production ») : une application de production nouvellement créée est « inactive » ; le bouton
   « Activer en reliant des comptes » du panneau de contrôle la passe en mode **restreint**, gratuit, où seuls les comptes reliés sont lisibles.
   Elle ne peut pas servir au public tant qu'un contrat n'est pas signé. Les clients de Quittancio ne pourront relier leur banque qu'après ce contrat.
8. **Ouverture au public** : tant que la restriction d'Enable Banking n'est pas levée, seule l'administration de la plateforme peut relier une banque
   (page « Rapprochement »). Une fois le contrat signé et la restriction levée, régler `ENABLE_BANKING_OUVERT=oui` pour l'ouvrir à tous les clients.
7. La page d'accueil n'annonce la connexion directe à la banque que si ces deux variables sont réglées sur le serveur ; et `ENABLE_BANKING_OUVERT=oui` sont réglées ; sinon elle écrit
   « arrive bientôt ».

## 4 ter. La liaison avec Signabail et Constatio (facultative)

`SIGNABAIL_WEBHOOK_SECRET` et `CONSTATIO_WEBHOOK_SECRET` (32 caractères au moins, jamais dans le dépôt), mêmes valeurs côté
expéditeurs. Marche à suivre : `docs/liaison/README.md`. Sans ces secrets, la fonction n'est pas proposée.

## 5. Recette avant ouverture

- [ ] Inscription, e-mail de confirmation reçu, premier logement, première location.
- [ ] Paramètres : compte où les locataires paient renseigné.
- [ ] Paiement saisi, quittance téléchargée, quittance reçue par e-mail.
- [ ] Lien de l'espace envoyé à un locataire d'essai : il voit où payer.
- [ ] Mot de passe oublié : e-mail reçu, nouveau mot de passe accepté.
- [ ] Pages légales : plus aucune mention « à compléter ».
- [ ] `/admin` visible par l'administrateur seulement.
- [ ] `/api/sante` surveillé par un service d'alerte (UptimeRobot ou équivalent).

## Ce que le site ne fait pas encore au lancement

Paiement en ligne des offres (les offres Plus et Pro s'attribuent depuis l'administration), synchronisation
automatique avec la banque (le dépôt d'un relevé est en place ; la synchronisation est écrite et attend le contrat de l'agrégateur),
avis d'échéance, invitation de collaborateurs, dépôt de documents, signature électronique, état des lieux,
répartition SCI. Les textes juridiques (conditions générales, confidentialité, lettres) et les seuils fiscaux sont à
faire relire par un professionnel.
