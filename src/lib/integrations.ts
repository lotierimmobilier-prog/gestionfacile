import "server-only";

// Services externes dont les clés se règlent chez l'hébergeur, en variables d'environnement (jamais dans le dépôt, qui est public).
// Tant qu'une clé manque, le service n'est pas proposé et aucun appel n'est fait. Ce fichier ne lit que la PRÉSENCE des variables
// (page Administration) ; l'appel à chaque service viendra avec sa fonctionnalité.

const regle = (cle: string) => Boolean(process.env[cle]?.trim());

export type Integration = { code: string; nom: string; role: string; variables: { cle: string; regle: boolean; obligatoire: boolean; aide: string }[]; actif: boolean };

export function etatIntegrations(): Integration[] {
  const def = (code: string, nom: string, role: string, vars: [string, boolean, string][]): Integration => {
    const variables = vars.map(([cle, obligatoire, aide]) => ({ cle, obligatoire, aide, regle: regle(cle) }));
    return { code, nom, role, variables, actif: variables.filter((v) => v.obligatoire).every((v) => v.regle) };
  };
  return [
    def("stripe", "Stripe", "Paiement en ligne des offres Plus et Pro Agence (abonnements).", [
      ["STRIPE_CLE_SECRETE", true, "Clé secrète (sk_live_… ou sk_test_…). Tableau de bord Stripe, Développeurs, Clés API."],
      ["NEXT_PUBLIC_STRIPE_CLE_PUBLIQUE", false, "Clé publiable (pk_live_… ou pk_test_…), seulement si un formulaire de paiement est affiché sur le site."],
      ["STRIPE_WEBHOOK_SECRET", true, "Secret de signature du webhook (whsec_…), point d'accès à déclarer : /api/stripe/webhook."],
      ["STRIPE_PRIX_PLUS", false, "Identifiant du prix mensuel de l'offre Plus (price_…)."],
      ["STRIPE_PRIX_PRO", false, "Identifiant du prix mensuel de l'offre Pro Agence (price_…)."],
    ]),
    def("docuseal", "DocuSeal", "Signature électronique des documents (bail, avenants, états des lieux).", [
      ["DOCUSEAL_CLE_API", true, "Clé API (jeton X-Auth-Token). DocuSeal, Paramètres, API."],
      ["DOCUSEAL_URL", false, "Adresse de l'API : https://api.docuseal.eu (compte européen) ou l'adresse de votre instance. Défaut : https://api.docuseal.eu."],
      ["DOCUSEAL_WEBHOOK_SECRET", true, "Secret partagé du webhook, point d'accès à déclarer : /api/docuseal/webhook."],
    ]),
  ];
}
