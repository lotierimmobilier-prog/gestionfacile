import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";
import { signerMessage } from "../src/lib/liaison";

// Parcours du lot 1 : inscription, accueil guidé, données d'exemple, limite de
// lots de l'offre gratuite, cloisonnement entre comptes. Les captures servent de
// démonstration des écrans (docs/captures/lot-1).
const CAPTURES = "docs/captures/lot-1";
const unique = Date.now();
// On attend la fin du chargement : une capture prise pendant l'hydratation de la page la perturbe.
const capture = async (page: Page, nom: string) => {
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: `${CAPTURES}/${nom}.png`, fullPage: true });
};

async function inscrire(page: Page, prenom: string, email: string) {
  await page.goto("/inscription");
  await page.getByLabel("Prénom").fill(prenom);
  await page.getByLabel("Nom", { exact: true }).fill("Recette");
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe").fill("phrase de passe de recette");
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page).toHaveURL(/\/bienvenue/);
}

async function ajouterLogement(page: Page, designation: string) {
  await page.goto("/biens");
  await page.getByLabel("Désignation").fill(designation);
  await page.getByLabel("Adresse", { exact: true }).fill("3 rue de la Paix");
  await page.getByLabel("Code postal").fill("69001");
  await page.getByLabel("Ville").fill("Lyon");
  await page.getByRole("button", { name: "Ajouter ce logement" }).click();
  await expect(page.getByRole("heading", { name: designation })).toBeVisible();
}

test.use({ viewport: { width: 1280, height: 800 } });

test("un particulier s'inscrit, découvre l'exemple, puis bute sur le 3e lot", async ({ page }) => {
  await page.goto("/");
  await capture(page, "01-accueil-public");
  await page.goto("/inscription");
  await capture(page, "02-inscription");

  await inscrire(page, "Alice", `alice-${unique}@exemple.test`);
  await page.getByLabel("3. Combien de logements louez-vous ?").fill("3");
  await capture(page, "03-bienvenue");
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();

  await expect(page).toHaveURL(/\/tableau-de-bord/);
  await expect(page.getByRole("heading", { name: "Bonjour Alice" })).toBeVisible();
  await expect(page.getByText("Ajoutez votre premier logement")).toBeVisible();
  await expect(page.getByText("Des données d'exemple sont chargées")).toBeVisible();
  await expect(page.getByText("0 sur 2")).toBeVisible();
  await capture(page, "04-tableau-de-bord");

  await page.goto("/biens");
  await expect(page.getByRole("heading", { name: "Appartement T2" })).toBeVisible();
  await capture(page, "05-biens-exemple");

  await ajouterLogement(page, "T2 rue des Lilas");
  await ajouterLogement(page, "Studio Croix-Rousse");
  await expect(page.getByText("2 logements sur les 2 de votre offre Gratuit")).toBeVisible();
  // La limite est atteinte : le formulaire laisse place à l'incitation.
  await expect(page.getByRole("button", { name: "Ajouter ce logement" })).toHaveCount(0);
  await capture(page, "06-biens-limite-atteinte");

  await page.getByRole("link", { name: "Voir les offres" }).click();
  await expect(page).toHaveURL(/\/abonnement\?motif=limite/);
  await expect(page.getByText("Pour en ajouter, passez à l'offre supérieure")).toBeVisible();
  await capture(page, "07-abonnement");

  // Un logement vendu libère une place.
  await page.goto("/biens");
  const carte = page.getByRole("listitem").filter({ hasText: "Studio Croix-Rousse" });
  await carte.getByLabel("Statut").selectOption("vendu");
  await carte.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("1 logement sur les 2 de votre offre Gratuit")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ajouter ce logement" })).toBeVisible();

  await page.getByRole("button", { name: "Supprimer l'exemple" }).click();
  await expect(page.getByRole("heading", { name: "Appartement T2" })).toHaveCount(0);

  await page.goto("/parametres");
  await expect(page.getByText("Alice Recette (vous)")).toBeVisible();
  await expect(page.getByText("fait partie de l'offre Pro Agence")).toBeVisible();
  await expect(page.getByRole("button", { name: "Enregistrer la personnalisation" })).toHaveCount(0);
  await capture(page, "08-parametres");
});

test("une agence démarre à l'essai, sans limite de lots, et ne voit pas les biens d'un autre compte", async ({ page }) => {
  await inscrire(page, "Chloé", `chloe-${unique}@exemple.test`);
  await page.getByText("Une agence").click();
  await page.getByLabel("2. Nom de votre compte").fill("Agence de recette");
  await page.getByRole("checkbox").uncheck();
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();

  await expect(page.getByText("Votre essai court encore 30 jours")).toBeVisible();
  await expect(page.getByText("Sans limite")).toBeVisible();
  await page.goto("/biens");
  await expect(page.getByText("Aucun logement pour l'instant")).toBeVisible();
  await expect(page.getByRole("heading", { name: "T2 rue des Lilas" })).toHaveCount(0);
  await expect(page.getByRole("listitem")).toHaveCount(0);
  await capture(page, "09-agence-biens-vide");
  for (const nom of ["Lot 1", "Lot 2", "Lot 3"]) await ajouterLogement(page, nom);
  await expect(page.getByText("3 logements en gestion")).toBeVisible();

  // L'agence personnalise son espace : couleur, logo, informations légales.
  await page.goto("/parametres");
  await page.getByLabel("Couleur de l'agence").fill("#7a1f3d");
  await page.getByLabel("Garder le bleu d'origine").uncheck();
  await page.getByLabel("Logo").setInputFiles("e2e/fixtures/logo-agence.png");
  await page.getByLabel("Raison sociale").fill("Agence de recette");
  await page.getByLabel("Forme juridique").fill("SAS");
  await page.getByLabel("SIRET").fill("123 456 789 00011");
  await page.getByLabel("Numéro de carte professionnelle").fill("CPI 0000 0000 000 000 000");
  await page.getByLabel("Garant financier").fill("Garant de recette");
  await page.getByRole("button", { name: "Enregistrer la personnalisation" }).click();
  await expect(page.getByText("Personnalisation enregistrée.")).toBeVisible();
  await expect(page.getByRole("banner").getByRole("img", { name: "Agence de recette" })).toBeVisible();
  await expect(page.getByRole("contentinfo")).toContainText("Agence de recette, SAS. SIRET 123 456 789 00011.");
  const couleur = await page.getByRole("button", { name: "Enregistrer la personnalisation" }).evaluate((b) => getComputedStyle(b).backgroundImage);
  expect(couleur).toContain("rgb(122, 31, 61)"); // le dégradé du bouton se termine sur la couleur de l'agence
  await page.goto("/biens");
  await capture(page, "11-agence-personnalisee");

  // Une couleur trop claire est refusée, avec l'explication.
  await page.goto("/parametres");
  await page.getByLabel("Couleur de l'agence").fill("#ffd400");
  await page.getByRole("button", { name: "Enregistrer la personnalisation" }).click();
  await expect(page.getByText("Cette couleur est trop claire")).toBeVisible();
  await capture(page, "12-parametres-agence");
});

test("sur téléphone : le menu passe en bas et le tableau de bord reste lisible", async ({ browser }) => {
  const contexte = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "fr-FR" });
  const page = await contexte.newPage();
  await inscrire(page, "Bruno", `bruno-${unique}@exemple.test`);
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  await expect(page.getByRole("navigation", { name: "Menu principal" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Biens", exact: true })).toBeVisible();
  const deborde = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(deborde).toBe(false);
  // Capture de l'écran visible seulement : le menu fixe se place mal dans une capture de page entière.
  await page.screenshot({ path: `${CAPTURES}/10-telephone-tableau-de-bord.png` });
  await contexte.close();
});

test("une page de gestion renvoie un visiteur non connecté vers la connexion", async ({ page }) => {
  await page.goto("/biens");
  await expect(page).toHaveURL(/\/connexion/);
});

test("référencement : pages publiques lisibles par les moteurs et les assistants, espace privé hors index", async ({ page, request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Sitemap:");
  expect(robots).toContain("Disallow: /tableau-de-bord");
  const plan = await (await request.get("/sitemap.xml")).text();
  expect(plan).toContain("/guides/revision-loyer-irl");
  const llms = await request.get("/llms.txt");
  expect(llms.ok()).toBe(true);
  expect(await llms.text()).toContain("# Quittancio");

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /quittancio\.fr\/?$/);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /gestion locative/);
  const blocs = await page.locator('script[type="application/ld+json"]').allTextContents();
  const types = blocs.map((b) => JSON.parse(b)["@type"]);
  expect(types).toEqual(expect.arrayContaining(["WebSite", "SoftwareApplication", "FAQPage"]));
  // Les questions des données structurées sont exactement celles affichées.
  const faq = blocs.map((b) => JSON.parse(b)).find((b) => b["@type"] === "FAQPage");
  for (const q of faq.mainEntity) await expect(page.getByRole("heading", { name: q.name })).toBeVisible();
  await capture(page, "13-accueil-complet");

  await page.goto("/guides/revision-loyer-irl");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Réviser un loyer avec l'IRL");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/guides\/revision-loyer-irl$/);
  await expect(page.getByRole("link", { name: /Service-Public\.fr/ }).first()).toBeVisible();
  await capture(page, "14-guide");

  await page.goto("/connexion");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
});

test("administration : l'adresse désignée règle l'offre des comptes, les autres ne voient pas la page", async ({ page }) => {
  // Un compte ordinaire : la page d'administration n'existe pas pour lui.
  await inscrire(page, "Denis", `denis-${unique}@exemple.test`);
  await page.getByLabel("2. Nom de votre compte").fill("Compte de Denis");
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  await expect(page).toHaveURL(/\/tableau-de-bord/);
  await expect(page.getByRole("link", { name: "Administration" })).toHaveCount(0);
  const reponse = await page.goto("/admin");
  expect(reponse?.status()).toBe(404);
  await page.context().clearCookies();

  // L'adresse est désignée côté serveur AVANT l'inscription : le droit s'ouvre à la création du compte.
  const email = `admin-${unique}@exemple.test`;
  execFileSync("psql", ["postgresql://postgres:postgres@127.0.0.1:54322/postgres", "-q", "-v", `e=${email}`], { input: "select public.admin_designer(:'e');" });
  await inscrire(page, "Jérôme", email);
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  await page.getByRole("link", { name: "Administration" }).click();
  await expect(page.getByRole("heading", { name: "Administration" })).toBeVisible();

  // Le plus récent en tête : la base de recette garde les comptes des passages précédents.
  const compte = page.getByRole("listitem").filter({ hasText: "Compte de Denis" }).first();
  await compte.getByRole("combobox", { name: "Offre de Compte de Denis" }).selectOption("plus");
  await compte.getByRole("button", { name: "Appliquer" }).click();
  await expect(compte.getByText("Offre mise à jour.")).toBeVisible();
  // Après enregistrement, la liste affiche bien la nouvelle offre.
  await expect(compte.getByRole("combobox", { name: "Offre de Compte de Denis" })).toHaveValue("plus");
  await page.reload();
  await expect(compte.getByRole("combobox", { name: "Offre de Compte de Denis" })).toHaveValue("plus");
  await page.screenshot({ path: `${CAPTURES}/15-administration.png` });

  // La limite de l'offre gratuite se règle ici, et les pages publiques suivent.
  const limite = page.getByLabel("Logements gratuits");
  await expect(page.getByText("2 logements aujourd'hui")).toBeVisible();
  await limite.fill("0");
  await page.getByRole("button", { name: "Enregistrer la limite" }).click();
  await expect(page.getByText("Indiquez un nombre entier de logements, entre 1 et 50.")).toBeVisible();
  try {
    await limite.fill("3");
    await page.getByRole("button", { name: "Enregistrer la limite" }).click();
    await expect(page.getByText("3 logements aujourd'hui")).toBeVisible();
    const visiteur = await (await page.context().browser()!.newContext()).newPage();
    await visiteur.goto("http://127.0.0.1:3000/");
    await expect(visiteur.getByText("Gratuit jusqu'à 3 logements, sans limite de durée.").first()).toBeVisible();
    expect(await (await visiteur.request.get("http://127.0.0.1:3000/llms.txt")).text()).toContain("Offre Gratuit : 3 logements");
  } finally {
    // Les autres parcours comptent sur deux logements gratuits.
    await page.getByLabel("Logements gratuits").fill("2");
    await page.getByRole("button", { name: "Enregistrer la limite" }).click();
    await expect(page.getByText("2 logements aujourd'hui")).toBeVisible();
  }
});

test("loyers : une location, un paiement partiel donne un reçu, le solde donne une quittance", async ({ page }) => {
  await inscrire(page, "Élise", `elise-${unique}@exemple.test`);
  await page.getByRole("checkbox").uncheck();
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  await ajouterLogement(page, "T2 des Lilas");

  // Entrée le 1er du mois dernier : deux loyers sont déjà dus.
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
  const entree = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  await page.goto("/locations");
  await page.getByLabel("Prénom du locataire").fill("Camille");
  await page.getByLabel("Nom du locataire", { exact: true }).fill("Durand");
  await page.getByLabel("Date d'entrée").fill(entree);
  await page.getByLabel("Loyer mensuel hors charges (€)").fill("600");
  await page.getByLabel("Charges mensuelles (€)").fill("50");

  // Dépôt de 1 200 € pour 600 € hors charges en location vide : refusé, avec l'explication.
  await page.getByLabel("Dépôt de garantie (€)").fill("1200");
  await page.getByRole("button", { name: "Créer la location" }).click();
  await expect(page.getByText("Dépôt de garantie trop élevé")).toBeVisible();
  await capture(page, "16-location-depot-refuse");
  await page.getByLabel("Dépôt de garantie (€)").fill("600");
  await page.getByRole("button", { name: "Créer la location" }).click();

  await expect(page).toHaveURL(/\/locations\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Camille Durand" })).toBeVisible();
  await expect(page.getByText("En retard (échu) : 1 300,00 €")).toBeVisible();
  await expect(page.getByRole("link", { name: /Quittance|Reçu/ })).toHaveCount(0);

  // 300 € reçus : paiement partiel, donc un reçu et pas de quittance.
  await page.getByLabel("Montant reçu (€)").fill("300");
  await page.getByRole("button", { name: "Enregistrer le paiement" }).click();
  await expect(page.getByText("Paiement enregistré.")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Reçu/ })).toHaveCount(1);
  await expect(page.getByRole("link", { name: /^Quittance/ })).toHaveCount(0);
  await expect(page.getByText("En retard (échu) : 1 000,00 €")).toBeVisible();

  // Le solde du premier mois : la quittance devient disponible.
  await page.getByLabel("Montant reçu (€)").fill("350");
  await page.getByRole("button", { name: "Enregistrer le paiement" }).click();
  await expect(page.getByRole("link", { name: /^Quittance/ })).toHaveCount(1);
  await expect(page.getByText("En retard (échu) : 650,00 €")).toBeVisible();
  await capture(page, "17-fiche-location");

  const lien = await page.getByRole("link", { name: /^Quittance/ }).getAttribute("href");
  const pdf = await page.request.get(lien!);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  const octets = await pdf.body();
  expect(octets.subarray(0, 5).toString()).toBe("%PDF-");
  (await import("node:fs")).writeFileSync("docs/captures/exemple-quittance.pdf", octets);

  // Le second mois est en retard : à partir de six jours, une relance est proposée ; sa lettre sort en PDF, une seule fois.
  if (new Date().getDate() >= 7) {
    await expect(page.getByText(/(Relance simple|Seconde relance|Dernier rappel|Mise en demeure) à envoyer\./)).toBeVisible();
    await page.getByRole("button", { name: "Préparer la lettre de relance" }).click();
    const relance = page.getByRole("link", { name: /^Lettre de relance/ });
    await expect(relance).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Préparer la lettre de relance" })).toHaveCount(0);
    const lettreRelance = await page.request.get((await relance.getAttribute("href"))!);
    expect(lettreRelance.headers()["content-type"]).toBe("application/pdf");
    (await import("node:fs")).writeFileSync("docs/captures/exemple-relance.pdf", await lettreRelance.body());
  }

  await page.goto("/loyers");
  // Le total appelé dépend du jour : le loyer du mois suivant est appelé deux semaines à l'avance.
  await expect(page.getByText(/650,00 € reçus sur 1 (300|950),00 € appelés\./)).toBeVisible();
  await expect(page.getByText("650,00 € en retard.")).toBeVisible();
  await capture(page, "18-loyers");

  await page.goto("/tableau-de-bord");
  await expect(page.getByText("Camille Durand : un loyer en retard")).toBeVisible();
  await capture(page, "19-tableau-de-bord-retard");

  // Un autre compte ne peut pas ouvrir cette quittance.
  await page.context().clearCookies();
  await inscrire(page, "Intrus", `intrus-${unique}@exemple.test`);
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  expect((await page.request.get(lien!)).status()).toBe(404);
});

test("révision et charges : gel d'un logement classé G, révision par l'IRL, dépense récupérable, régularisation", async ({ page }) => {
  await inscrire(page, "Hugo", `hugo-${unique}@exemple.test`);
  await page.getByRole("checkbox").uncheck();
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  await ajouterLogement(page, "T3 du Parc");

  // Entrée il y a 13 mois : la date anniversaire est passée.
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 13);
  const entree = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  await page.goto("/locations");
  await page.getByLabel("Nom du locataire", { exact: true }).fill("Bernard");
  await page.getByLabel("Date d'entrée").fill(entree);
  await page.getByLabel("Loyer mensuel hors charges (€)").fill("507");
  await page.getByLabel("Charges mensuelles (€)").fill("50");
  await page.getByRole("button", { name: "Créer la location" }).click();
  await expect(page).toHaveURL(/\/locations\/[0-9a-f-]{36}$/);
  const fiche = page.url();

  // Le tableau de bord annonce la révision ; la page des révisions donne le calcul.
  await page.goto("/tableau-de-bord");
  await expect(page.getByText("Un loyer à réviser")).toBeVisible();
  await page.getByRole("link", { name: "Voir les révisions" }).click();
  await expect(page.getByText("Nouveau loyer hors charges")).toBeVisible();
  await capture(page, "20-revisions");

  // Logement classé G : la hausse est refusée, avec l'explication.
  await page.goto("/biens");
  await page.getByRole("link", { name: "T3 du Parc" }).click();
  await page.getByLabel("Classe du DPE").selectOption("G");
  await page.getByRole("button", { name: "Enregistrer la fiche" }).click();
  await expect(page.getByText("Fiche du logement enregistrée.")).toBeVisible();
  await page.goto(fiche);
  await expect(page.getByText("Loyer gelé : ce logement est classé G")).toBeVisible();
  await expect(page.getByRole("button", { name: "Appliquer la révision" })).toHaveCount(0);
  await capture(page, "21-revision-gelee");

  // Reclassé D : la révision s'applique, la lettre au locataire est disponible.
  await page.goto("/biens");
  await page.getByRole("link", { name: "T3 du Parc" }).click();
  await page.getByLabel("Classe du DPE").selectOption("D");
  await page.getByRole("button", { name: "Enregistrer la fiche" }).click();
  await expect(page.getByText("Fiche du logement enregistrée.")).toBeVisible();
  await page.goto(fiche);
  await page.getByRole("button", { name: "Appliquer la révision" }).click();
  // Le bloc se met à jour : la révision appliquée apparaît dans l'historique, avec sa lettre.
  await expect(page.getByRole("link", { name: /Lettre au locataire/ })).toBeVisible();
  const lettre = await page.getByRole("link", { name: /Lettre au locataire/ }).getAttribute("href");
  const pdf = await page.request.get(lettre!);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  (await import("node:fs")).writeFileSync("docs/captures/exemple-lettre-revision.pdf", await pdf.body());
  await expect(page.getByText(/La prochaine révision est possible à partir du/)).toBeVisible();

  // Une taxe d'ordures ménagères de 500 € : récupérable, elle entre dans la régularisation.
  await page.goto("/depenses");
  await page.getByLabel("Dépense", { exact: true }).fill("Taxe d'enlèvement des ordures ménagères");
  await page.getByLabel("Montant payé (€)").fill("500");
  await page.getByLabel("Catégorie").selectOption("teom");
  await page.getByLabel("Logement concerné").selectOption({ label: "T3 du Parc" });
  await page.getByRole("button", { name: "Enregistrer la dépense" }).click();
  await expect(page.getByText("Dépense enregistrée.")).toBeVisible();
  await expect(page.getByText("500,00 € récupérables auprès de vos locataires")).toBeVisible();
  await capture(page, "22-depenses");

  // Douze mois de provisions à 50 € = 600 € appelés contre 500 € de charges : 100 € à rendre.
  const fin = new Date(d); fin.setMonth(fin.getMonth() + 12); fin.setDate(0);
  const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  const aujourdhui = iso(new Date());
  await page.goto(`${fiche}?regul_debut=${entree}&regul_fin=${aujourdhui}#charges`);
  await expect(page.getByText("Charges récupérables payées (1 dépense)")).toBeVisible();
  await page.goto(`${fiche}?regul_debut=${entree}&regul_fin=${iso(fin)}`);
  await expect(page.getByText("Charges récupérables payées (0 dépense)")).toBeVisible();   // la taxe, payée aujourd'hui, est hors de cette période
  await page.goto(`${fiche}?regul_debut=${iso(new Date(d.getFullYear(), d.getMonth() + 2, 1))}&regul_fin=${aujourdhui}`);
  await expect(page.getByText("Trop-perçu à rendre au locataire")).toBeVisible();
  await capture(page, "23-regularisation");
  await page.getByRole("button", { name: "Enregistrer la régularisation" }).click();
  await expect(page.getByText("100,00 € rendus")).toBeVisible();
  await expect(page.getByText(/trop-perçu de charges crédité/)).toBeVisible();
});

test("agence : mandat, dépôt de garantie hors honoraires, compte rendu de gestion et son PDF", async ({ page }) => {
  await inscrire(page, "Inès", `ines-${unique}@exemple.test`);
  await page.getByText("Une agence").click();
  await page.getByLabel("2. Nom de votre compte").fill("Agence Inès");
  await page.getByRole("checkbox").uncheck();
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  await ajouterLogement(page, "Appartement Dupont");

  // Le mandat s'inscrit au registre, puis le logement s'y rattache avant sa première location.
  await page.getByRole("link", { name: "Mandats" }).click();
  await page.getByLabel("Prénom du propriétaire").fill("Paul");
  await page.getByLabel("Nom ou raison sociale").fill("Dupont");
  await page.getByLabel("Honoraires de gestion (% HT)").fill("7");
  await page.getByRole("button", { name: "Inscrire le mandat au registre" }).click();
  await expect(page.getByText("Mandat n° 1", { exact: true })).toBeVisible();
  await page.getByLabel("Logement à rattacher au mandat n° 1").selectOption({ label: "Appartement Dupont" });
  await page.getByRole("button", { name: "Rattacher ce logement" }).click();
  await expect(page.getByText("Logements : Appartement Dupont.")).toBeVisible();
  await capture(page, "24-mandats");

  const d = new Date(); d.setDate(1);
  const debutMois = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  const aujourdhui = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-${String(new Date().getDate()).padStart(2, "0")}`;
  await page.goto("/locations");
  await page.getByLabel("Nom du locataire", { exact: true }).fill("Martin");
  await page.getByLabel("Date d'entrée").fill(debutMois);
  await page.getByLabel("Loyer mensuel hors charges (€)").fill("800");
  await page.getByLabel("Charges mensuelles (€)").fill("60");
  await page.getByLabel("Dépôt de garantie (€)").fill("800");
  await page.getByRole("button", { name: "Créer la location" }).click();
  await expect(page).toHaveURL(/\/locations\/[0-9a-f-]{36}$/);

  // Dépôt de garantie puis loyer : le dépôt ne règle aucun loyer.
  await page.getByRole("button", { name: "Enregistrer le dépôt reçu" }).click();
  await expect(page.getByText("800,00 €, reçu")).toBeVisible();
  await expect(page.getByText("En retard (échu) : 860,00 €")).toBeVisible();
  await page.getByLabel("Montant reçu (€)").fill("860");
  await page.getByRole("button", { name: "Enregistrer le paiement" }).click();
  await expect(page.getByText("À jour", { exact: true }).first()).toBeVisible();

  // Compte rendu du mois : 860 € encaissés, honoraires 7 % HT = 60,20 €, TVA 12,04 €, net 787,76 €.
  await page.goto(`/crg?debut=${debutMois}&fin=${aujourdhui}`);
  await page.getByRole("button", { name: "Calculer le compte rendu" }).click();
  await expect(page.getByText("−60,20 €")).toBeVisible();
  await expect(page.getByText("−12,04 €")).toBeVisible();
  await expect(page.getByText("787,76 €")).toBeVisible();
  await expect(page.getByText("Dépôts de garantie reçus : 800,00 €, hors honoraires et hors reversement.")).toBeVisible();
  await capture(page, "25-crg-apercu");
  await page.getByRole("button", { name: "Valider le compte rendu" }).click();
  await expect(page.getByRole("heading", { name: /CRG n° 1, Paul Dupont/ })).toBeVisible();
  await capture(page, "26-crg-etablis");

  const lien = await page.getByRole("link", { name: /Compte rendu n° 1/ }).getAttribute("href");
  const pdf = await page.request.get(lien!);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  (await import("node:fs")).writeFileSync("docs/captures/exemple-crg.pdf", await pdf.body());

  // Banque : compte de l'agence, IBAN du propriétaire, puis l'ordre de virement du reversement.
  await page.getByRole("link", { name: "Banque" }).click();
  await page.getByLabel("Titulaire du compte").fill("Agence Inès");
  await page.getByLabel("IBAN", { exact: true }).fill("FR76 3000 6000 0112 3456 7890 188");
  await page.getByLabel("Identifiant créancier SEPA (ICS)").fill("FR12ZZZ123456");
  await page.getByRole("button", { name: "Enregistrer le compte" }).click();
  await expect(page.getByText("Cet IBAN n'est pas valide")).toBeVisible();            // clé de contrôle fausse
  await page.getByLabel("IBAN", { exact: true }).fill("FR76 3000 6000 0112 3456 7890 189");
  await page.getByRole("button", { name: "Enregistrer le compte" }).click();
  await expect(page.getByText("IBAN se terminant par 0189")).toBeVisible();
  await page.getByRole("link", { name: "Mandats" }).click();
  await page.getByLabel("IBAN du propriétaire, mandat n° 1").fill("DE89 3704 0044 0532 0130 00");
  await page.getByRole("button", { name: "Enregistrer l'IBAN" }).click();
  await expect(page.getByText("Reversements sur l'IBAN se terminant par 3000.")).toBeVisible();
  await page.getByRole("link", { name: "Banque" }).click();
  await page.getByRole("button", { name: "Préparer les virements" }).click();
  await expect(page.getByRole("heading", { name: /Ordre n° 1 : virements/ })).toBeVisible();
  const virement = await (await page.request.get((await page.getByRole("link", { name: /Fichier XML de l'ordre n° 1/ }).getAttribute("href"))!)).text();
  expect(virement).toContain("pain.001.001.03");
  expect(virement).toContain('<InstdAmt Ccy="EUR">787.76</InstdAmt>');
  expect(virement).toContain("<IBAN>DE89370400440532013000</IBAN>");
  expect(virement).toContain("<IBAN>FR7630006000011234567890189</IBAN>");

  // Prélèvement : un second logement, loué et pas encore payé, avec un mandat de prélèvement.
  await ajouterLogement(page, "Studio à prélever");
  await page.goto("/locations");
  await page.getByLabel("Logement loué").selectOption({ label: "Studio à prélever, 3 rue de la Paix, 69001 Lyon" });
  await page.getByLabel("Nom du locataire", { exact: true }).fill("Leroy");
  await page.getByLabel("Date d'entrée").fill(debutMois);
  await page.getByLabel("Loyer mensuel hors charges (€)").fill("450");
  await page.getByRole("button", { name: "Créer la location" }).click();
  await expect(page).toHaveURL(/\/locations\/[0-9a-f-]{36}$/);
  await page.getByText("Enregistrer un mandat de prélèvement").click();
  await page.getByLabel("IBAN du locataire").fill("DE89 3704 0044 0532 0130 00");
  await page.getByRole("button", { name: "Enregistrer le mandat" }).click();
  await expect(page.getByText(/Mandat QT-[0-9A-F]{12}, signé le/)).toBeVisible();
  await page.getByRole("link", { name: "Banque" }).click();
  await page.getByRole("button", { name: "Préparer les prélèvements" }).click();
  await expect(page.getByRole("heading", { name: /Ordre n° 2 : prélèvements/ })).toBeVisible();
  await capture(page, "27-banque");
  const prelevement = await (await page.request.get((await page.getByRole("link", { name: /Fichier XML de l'ordre n° 2/ }).getAttribute("href"))!)).text();
  expect(prelevement).toContain("pain.008.001.02");
  expect(prelevement).toContain('<InstdAmt Ccy="EUR">450.00</InstdAmt>');
  expect(prelevement).toMatch(/<MndtId>QT-[0-9A-F]{12}<\/MndtId>/);
  expect(prelevement).toContain("<Id>FR12ZZZ123456</Id>");
  (await import("node:fs")).writeFileSync("docs/captures/exemple-prelevements.xml", prelevement);
  // La banque est passée : le loyer prélevé est encaissé.
  await page.getByRole("button", { name: "Prélèvements exécutés" }).click();
  await expect(page.getByText("Ordre comptabilisé.").or(page.getByText("Comptabilisé").first())).toBeVisible();
  await page.goto("/loyers");
  await expect(page.getByText("Aucun retard.")).toBeVisible();

  // GLI : contrat, adhésion d'une location, cotisation du mois (2,5 % de 860 € = 21,50 €), paiement à l'assureur.
  await page.getByRole("link", { name: "GLI" }).click();
  await page.getByLabel("Assureur").fill("Assureur Recette");
  await page.getByLabel("Numéro du contrat").fill("GLI-2026-001");
  await page.getByLabel("Taux de cotisation (%)").fill("2,5");
  await page.getByRole("button", { name: "Enregistrer le contrat" }).click();
  await expect(page.getByRole("heading", { name: "Assureur Recette, contrat GLI-2026-001" })).toBeVisible();
  await page.getByLabel("Location à couvrir, contrat GLI-2026-001").selectOption({ label: "Martin, Appartement Dupont" });
  await page.getByRole("button", { name: "Couvrir cette location" }).click();
  await expect(page.getByText("21,50 € par mois")).toBeVisible();
  await page.getByRole("button", { name: "Calculer la cotisation" }).click();
  await expect(page.getByText("Cotisation à régler à l'assureur")).toBeVisible();
  await capture(page, "28-gli-cotisation");
  await page.getByRole("button", { name: "Établir la cotisation" }).click();
  await expect(page.getByText("À payer")).toBeVisible();
  await page.getByRole("button", { name: "Marquer payée" }).click();
  await expect(page.getByText("Payée", { exact: true })).toBeVisible();
  await capture(page, "29-gli");

  // Un compte particulier n'a ni mandats ni CRG.
  await page.context().clearCookies();
  await inscrire(page, "Jean", `jean-${unique}@exemple.test`);
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  await expect(page.getByRole("link", { name: "Mandats" })).toHaveCount(0);
  expect((await page.goto("/crg"))?.status()).toBe(404);
  expect((await page.request.get(lien!)).status()).toBe(404);
});

test("départ et espace locataire : lien personnel, quittance, retenues, décompte de sortie, clôture", async ({ page, browser }) => {
  await inscrire(page, "Nora", `nora-${unique}@exemple.test`);
  await page.getByText("Une agence").click();
  await page.getByLabel("2. Nom de votre compte").fill("Agence Nora");
  await page.getByRole("checkbox").uncheck();
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  await ajouterLogement(page, "Studio des Tilleuls");

  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
  const entree = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  await page.goto("/locations");
  await page.getByLabel("Prénom du locataire").fill("Hugo");
  await page.getByLabel("Nom du locataire", { exact: true }).fill("Petit");
  await page.getByLabel("Date d'entrée").fill(entree);
  await page.getByLabel("Loyer mensuel hors charges (€)").fill("600");
  await page.getByLabel("Charges mensuelles (€)").fill("50");
  await page.getByLabel("Dépôt de garantie (€)").fill("600");
  await page.getByRole("button", { name: "Créer la location" }).click();
  await expect(page).toHaveURL(/\/locations\/[0-9a-f-]{36}$/);
  const fiche = page.url();
  await page.getByLabel("Montant reçu (€)").fill("650");
  await page.getByRole("button", { name: "Enregistrer le paiement" }).click();
  await expect(page.getByText("Paiement enregistré.")).toBeVisible();

  // Le lien du locataire n'est affiché qu'une fois.
  await page.getByRole("button", { name: "Créer le lien d'accès" }).click();
  const message = await page.getByText(/Lien à transmettre au locataire/).textContent();
  const lien = message!.match(/\/espace\/[A-Za-z0-9_-]+/)![0];
  await capture(page, "30-espace-lien");

  // Le locataire ouvre son espace sans compte, et télécharge sa quittance.
  const visiteur = await (await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris" })).newPage();
  await visiteur.goto(`http://127.0.0.1:3000${lien}`);
  await expect(visiteur.getByRole("heading", { name: "Bonjour Hugo Petit." })).toBeVisible();
  await expect(visiteur.getByText("650,00 € à régler.")).toBeVisible();
  await visiteur.screenshot({ path: `${CAPTURES}/31-espace-locataire.png`, fullPage: true });
  const quittance = await visiteur.request.get(`http://127.0.0.1:3000${await visiteur.getByRole("link", { name: /^Quittance/ }).first().getAttribute("href")}`);
  expect(quittance.status()).toBe(200);
  expect(quittance.headers()["content-type"]).toBe("application/pdf");
  expect((await visiteur.goto("http://127.0.0.1:3000/espace/jeton-invente"))?.status()).toBe(404);

  // Départ : remise des clés aujourd'hui, une retenue, le décompte, puis la clôture.
  await page.goto(fiche);
  const aujourdhui = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
  await page.getByLabel("Remise des clés le").fill(aujourdhui);
  await page.getByLabel("État des lieux de sortie").selectOption("non");
  await page.getByRole("button", { name: "Ouvrir le départ" }).click();
  await expect(page.getByText("En cours", { exact: true })).toBeVisible();
  await page.getByLabel("Libellé de la retenue 1").fill("Remplacement d'une vitre");
  await page.getByLabel("Montant de la retenue 1 (€)").fill("120");
  await page.getByRole("button", { name: "Enregistrer les retenues" }).click();
  await expect(page.getByText("Retenues enregistrées. Le décompte est mis à jour.")).toBeVisible();
  await expect(page.locator("dl").getByText("Remplacement d'une vitre")).toBeVisible();
  await page.getByLabel("Nouvelle adresse du locataire").fill("5 rue Neuve");
  await page.getByLabel("Code postal", { exact: true }).fill("69002");
  await page.getByLabel("Ville du locataire").fill("Lyon");
  await page.getByRole("button", { name: "Enregistrer l'adresse" }).click();
  await expect(page.getByText("Adresse enregistrée.")).toBeVisible();
  await capture(page, "32-depart-decompte");
  const pdf = await page.request.get(`${fiche}/decompte`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  (await import("node:fs")).writeFileSync("docs/captures/exemple-decompte.pdf", await pdf.body());

  await page.goto("/tableau-de-bord");
  await expect(page.getByText("Hugo Petit : dépôt de garantie à restituer")).toBeVisible();
  await page.goto(fiche);
  await page.getByRole("button", { name: /^Clôturer/ }).click();
  await expect(page.getByText("Clôturé", { exact: true })).toBeVisible();
  await page.goto("/departs");
  await expect(page.getByRole("heading", { name: "Clôturés" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Hugo Petit" })).toBeVisible();
  await capture(page, "33-departs");

  // Le lien désactivé ne donne plus rien.
  await page.goto(fiche);
  await page.getByRole("button", { name: "Désactiver le lien" }).click();
  await expect(page.getByText("Aucun lien n'est actif.")).toBeVisible();
  expect((await visiteur.goto(`http://127.0.0.1:3000${lien}`))?.status()).toBe(404);
});

test("modèles de courriers : une agence réécrit sa relance, un compte gratuit aussi", async ({ page }) => {
  await inscrire(page, "Maud", `maud-${unique}@exemple.test`);
  await page.getByText("Une agence").click();
  await page.getByLabel("2. Nom de votre compte").fill("Agence Maud");
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  await page.goto("/parametres");
  await page.getByRole("link", { name: "Voir les modèles" }).click();
  await expect(page.getByRole("heading", { name: "Modèles de courriers" })).toBeVisible();
  await expect(page.getByText("Texte d'origine", { exact: true })).toHaveCount(4);

  // Sans le montant, le modèle est refusé et la saisie reste à l'écran.
  const texte = page.getByLabel("Texte de la lettre, relance simple");
  await texte.fill("Bonjour, pensez à votre loyer.");
  await page.getByRole("button", { name: "Enregistrer ce modèle" }).first().click();
  await expect(page.getByText("Le texte doit contenir {{montant}}")).toBeVisible();
  await expect(texte).toHaveValue("Bonjour, pensez à votre loyer.");

  await page.getByLabel("Titre de la lettre, relance simple").fill("Petit rappel");
  await texte.fill("Il reste {{montant}} à régler pour le logement situé {{logement}}.\n\nMerci d'avance, {{bailleur}}");
  await page.getByRole("button", { name: "Enregistrer ce modèle" }).first().click();
  await expect(page.getByText("Texte personnalisé", { exact: true })).toHaveCount(1);
  await capture(page, "34-modeles");
  await page.getByRole("button", { name: /Revenir au texte d'origine/ }).click();
  await expect(page.getByText("Texte d'origine", { exact: true })).toHaveCount(4);
  await expect(page.getByLabel("Titre de la lettre, relance simple")).toHaveValue("Rappel de loyer");

  // Offre gratuite : les lettres se réécrivent aussi.
  await page.context().clearCookies();
  await inscrire(page, "Rémi", `remi-${unique}@exemple.test`);
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  await page.goto("/modeles");
  await expect(page.getByRole("button", { name: "Enregistrer ce modèle" })).toHaveCount(4);
  await page.getByLabel("Titre de la lettre, relance simple").fill("Un petit oubli ?");
  await page.getByRole("button", { name: "Enregistrer ce modèle" }).first().click();
  await expect(page.getByText("Texte personnalisé", { exact: true })).toHaveCount(1);
});

test("rapports : bilan de l'année, micro-foncier ou réel, export réservé aux offres payantes", async ({ page }) => {
  await inscrire(page, "Lucie", `lucie-${unique}@exemple.test`);
  await page.getByRole("checkbox").uncheck();
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  await page.getByRole("link", { name: "Rapports" }).click();
  await expect(page.getByText(/Aucun loyer encaissé ni dépense enregistrée/)).toBeVisible();

  await ajouterLogement(page, "T2 des Lilas");
  const d = new Date(); d.setDate(1);
  const entree = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  await page.goto("/locations");
  await page.getByLabel("Prénom du locataire").fill("Camille");
  await page.getByLabel("Nom du locataire", { exact: true }).fill("Durand");
  await page.getByLabel("Date d'entrée").fill(entree);
  await page.getByLabel("Loyer mensuel hors charges (€)").fill("600");
  await page.getByLabel("Charges mensuelles (€)").fill("50");
  await page.getByRole("button", { name: "Créer la location" }).click();
  await expect(page).toHaveURL(/\/locations\/[0-9a-f-]{36}$/);
  await page.getByLabel("Montant reçu (€)").fill("650");
  await page.getByRole("button", { name: "Enregistrer le paiement" }).click();
  await expect(page.getByText("Paiement enregistré.")).toBeVisible();

  await page.getByRole("link", { name: "Rapports" }).click();
  await expect(page.getByRole("heading", { name: "Location nue : revenus fonciers" })).toBeVisible();
  await expect(page.getByText("Revenu imposable : 420,00 €")).toBeVisible();      // 600 € moins 30 %
  await expect(page.getByText("Loyers bruts encaissés")).toBeVisible();
  await expect(page.getByText("Revenu imposable le plus bas")).toHaveCount(1);
  await capture(page, "35-rapports");
  // Offre gratuite : pas d'export, ni par l'écran ni par l'adresse.
  await expect(page.getByText("L'export des écritures fait partie des offres Plus et Pro Agence.")).toBeVisible();
  expect((await page.request.get(`/rapports/export?annee=${d.getFullYear()}`)).status()).toBe(403);

  // Une agence à l'essai télécharge ses écritures.
  await page.context().clearCookies();
  await inscrire(page, "Sami", `sami-${unique}@exemple.test`);
  await page.getByText("Une agence").click();
  await page.getByLabel("2. Nom de votre compte").fill("Agence Sami");
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  await page.goto("/rapports");
  const csv = await page.request.get((await page.getByRole("link", { name: /Télécharger les écritures/ }).getAttribute("href"))!);
  expect(csv.status()).toBe(200);
  expect(await csv.text()).toContain("Numéro;Date;Journal;Compte");
});

test("e-mail : la quittance part au locataire avec sa pièce jointe, et l'envoi est tracé", async ({ page }) => {
  const fs = await import("node:fs");
  fs.rmSync(".courriels", { recursive: true, force: true });
  await inscrire(page, "Zoé", `zoe-${unique}@exemple.test`);
  await page.getByRole("checkbox").uncheck();
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  await ajouterLogement(page, "T2 des Lilas");
  const d = new Date(); d.setDate(1);
  await page.goto("/locations");
  await page.getByLabel("Prénom du locataire").fill("Camille");
  await page.getByLabel("Nom du locataire", { exact: true }).fill("Durand");
  await page.getByLabel("Date d'entrée").fill(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`);
  await page.getByLabel("Loyer mensuel hors charges (€)").fill("600");
  await page.getByRole("button", { name: "Créer la location" }).click();
  await expect(page).toHaveURL(/\/locations\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Envoyer par e-mail" })).toHaveCount(0);   // rien à envoyer tant que rien n'est payé
  await page.getByLabel("Montant reçu (€)").fill("600");
  await page.getByRole("button", { name: "Enregistrer le paiement" }).click();
  await expect(page.getByText("Paiement enregistré.")).toBeVisible();

  // Sans adresse valable, rien ne part.
  await page.getByLabel("Adresse e-mail du locataire").fill("camille");
  await page.getByRole("button", { name: "Envoyer au locataire" }).click();
  await expect(page.getByText("Indiquez l'adresse e-mail du locataire.")).toBeVisible();
  expect(fs.existsSync(".courriels")).toBe(false);

  await page.getByLabel("Adresse e-mail du locataire").fill("camille.durand@exemple.test");
  await page.getByRole("button", { name: "Envoyer au locataire" }).click();
  await expect(page.getByText("E-mail envoyé à camille.durand@exemple.test.")).toBeVisible();
  await expect(page.getByText("Envoyé", { exact: true })).toBeVisible();
  await capture(page, "36-envoi-email");
  const messages = fs.readdirSync(".courriels").map((f) => JSON.parse(fs.readFileSync(`.courriels/${f}`, "utf8")));
  expect(messages).toHaveLength(1);
  expect(messages[0]).toMatchObject({ a: "camille.durand@exemple.test", de: "Zoé Recette via Quittancio", repondreA: `zoe-${unique}@exemple.test` });
  expect(messages[0].objet).toMatch(/^Votre quittance de loyer, /);
  expect(messages[0].piece).toMatch(/\.pdf$/);
  expect(messages[0].octets).toBeGreaterThan(1000);
});

test("relances automatiques : calendrier, option du compte, passage quotidien, mise en demeure à poster", async ({ page, request }) => {
  const fs = await import("node:fs");
  await inscrire(page, "Rose", `rose-${unique}@exemple.test`);
  await page.getByText("Une agence").click();
  await page.getByLabel("2. Nom de votre compte").fill("Agence Rose");
  await page.getByRole("checkbox").uncheck();
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  await ajouterLogement(page, "Studio A");
  await ajouterLogement(page, "Studio B");

  // Deux locations en retard : l'une de 8 jours (relance simple), l'autre de 40 jours (mise en demeure).
  const ilYA = (jours: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(Date.now() - jours * 86400000));
  const fiches: Record<string, string> = {};
  for (const [nom, logement, jours] of [["Martin", "Studio A", 8], ["Bernard", "Studio B", 40]] as const) {
    await page.goto("/locations");
    await page.getByLabel("Logement loué").selectOption((await page.locator("option", { hasText: logement }).getAttribute("value"))!);
    await page.getByLabel("Nom du locataire", { exact: true }).fill(nom);
    await page.getByLabel("Adresse e-mail du locataire").fill(`${nom.toLowerCase()}@exemple.test`);
    await page.getByLabel("Date d'entrée").fill(ilYA(jours));
    await page.getByLabel("Loyer mensuel hors charges (€)").fill("500");
    await page.getByRole("button", { name: "Créer la location" }).click();
    await expect(page).toHaveURL(/\/locations\/[0-9a-f-]{36}$/);
    fiches[nom] = page.url();
  }

  // Sans le secret, le passage est refusé ; option coupée, il ne fait rien.
  expect((await request.post("/api/cron/relances")).status()).toBe(401);
  const passer = async () => (await request.post("/api/cron/relances", { headers: { authorization: "Bearer secret-local-de-developpement" } })).json();
  await passer();                                                              // vide ce que d'autres comptes d'essai auraient en attente
  expect((await passer()).relances).toBe(0);

  await page.goto("/parametres");
  await expect(page.getByText("J+6", { exact: true })).toBeVisible();
  await expect(page.getByText("Mise en demeure, à poster en lettre recommandée")).toBeVisible();
  await page.getByLabel(/Envoyer les relances automatiquement/).check();
  await page.locator("form", { has: page.getByLabel(/Envoyer les relances automatiquement/) }).getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText("Envoi automatique activé", { exact: true })).toBeVisible();
  await expect(page.getByLabel(/Envoyer les relances automatiquement/)).toBeChecked();
  await capture(page, "37-relances-automatiques");

  fs.rmSync(".courriels", { recursive: true, force: true });
  expect(await passer()).toEqual({ relances: 2, envoyees: 1, aPoster: 1, sansAdresse: 0, echecs: 0 });
  expect((await passer()).relances).toBe(0);                                   // rien ne part deux fois
  const messages = fs.readdirSync(".courriels").map((f) => JSON.parse(fs.readFileSync(`.courriels/${f}`, "utf8")));
  expect(messages.map((m) => m.a).sort()).toEqual([`martin@exemple.test`, `rose-${unique}@exemple.test`].sort());
  expect(messages.find((m) => m.a === "martin@exemple.test").objet).toBe("Rappel de loyer");
  expect(messages.find((m) => m.a !== "martin@exemple.test").objet).toBe("À poster en recommandé : mise en demeure de Bernard");

  // La relance simple est tracée ; la mise en demeure attend son recommandé.
  await page.goto(fiches.Martin);
  await expect(page.getByText("Automatique", { exact: true })).toBeVisible();
  await expect(page.getByText("Rappel de loyer, à martin@exemple.test")).toBeVisible();
  await page.goto(fiches.Bernard);
  await expect(page.getByText("À poster en lettre recommandée avec avis de réception.")).toBeVisible();
  await page.getByLabel("Numéro du recommandé").fill("1A 123 456 7890 1");
  await page.getByRole("button", { name: "Noter le recommandé" }).click();
  await expect(page.getByText(/Postée en recommandé le .*, n° 1A 123 456 7890 1\./)).toBeVisible();
  await capture(page, "38-mise-en-demeure-recommande");
});

test("avant lancement : pages légales, mot de passe oublié, correction d'un locataire, export des données", async ({ page, request }) => {
  // Pages légales ouvertes à tous, en-têtes de sécurité en place, contrôle de santé.
  for (const [chemin, titre] of [["/mentions-legales", "Mentions légales"], ["/conditions", "Conditions générales d'utilisation"], ["/confidentialite", "Politique de confidentialité"]]) {
    await page.goto(chemin);
    await expect(page.getByRole("heading", { level: 1, name: titre })).toBeVisible();
  }
  await page.goto("/mentions-legales");
  await expect(page.getByText(/édités par LOTIER, SARL au capital de 7 500 €/)).toBeVisible();
  await expect(page.getByText("Contact : bonjour@quittancio.fr.")).toBeVisible();
  const accueil = await request.get("/");
  expect(accueil.headers()["x-frame-options"]).toBe("DENY");
  expect(accueil.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(await (await request.get("/api/sante")).json()).toEqual({ etat: "ok" });

  // Sans accepter les conditions, pas de compte.
  const email = `nina-${unique}@exemple.test`;
  await page.goto("/inscription");
  await page.getByLabel("Prénom").fill("Nina");
  await page.getByLabel("Nom", { exact: true }).fill("Recette");
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe").fill("phrase de passe de recette");
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page.getByText("Pour créer un compte, acceptez les conditions générales d'utilisation.")).toBeVisible();
  await page.getByRole("checkbox", { name: /J'accepte les conditions générales/ }).check();
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page).toHaveURL(/\/bienvenue/);
  await page.getByRole("checkbox", { name: /exemple/i }).uncheck();
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();

  expect((await page.goto("/page-qui-n-existe-pas"))?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Cette page n'existe pas." })).toBeVisible();

  // Une faute de frappe dans l'e-mail du locataire se corrige.
  await ajouterLogement(page, "T2 des Lilas");
  await page.goto("/locations");
  await page.getByLabel("Nom du locataire", { exact: true }).fill("Durant");
  await page.getByLabel("Date d'entrée").fill(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date()));
  await page.getByLabel("Loyer mensuel hors charges (€)").fill("600");
  await page.getByRole("button", { name: "Créer la location" }).click();
  await expect(page).toHaveURL(/\/locations\/[0-9a-f-]{36}$/);
  await page.getByText("Durant, sans adresse e-mail").click();
  await page.getByLabel("Nom", { exact: true }).fill("Durand");
  await page.getByLabel("E-mail du locataire").fill("camille.durand@exemple.test");
  await page.getByRole("button", { name: "Enregistrer le locataire" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Durand" })).toBeVisible();
  await expect(page.getByText("Durand, camille.durand@exemple.test")).toBeVisible();

  // Export des données : le titulaire reçoit tout son compte, et rien d'autre.
  await page.goto("/parametres");
  const exportation = await page.request.get((await page.getByRole("link", { name: "Télécharger mes données" }).getAttribute("href"))!);
  const donnees = await exportation.json();
  expect(donnees.lots).toHaveLength(1);
  expect(donnees.locataires[0]).toMatchObject({ nom: "Durand", email: "camille.durand@exemple.test" });

  // Mot de passe oublié : même réponse que le compte existe ou non, puis le lien reçu ouvre le changement.
  await page.context().clearCookies();
  await page.goto("/connexion");
  await page.getByRole("link", { name: "Mot de passe oublié ?" }).click();
  await expect(page.getByRole("heading", { name: "Mot de passe oublié" })).toBeVisible();
  await page.getByLabel("Adresse e-mail").fill("inconnu@exemple.test");
  await page.getByRole("button", { name: "Recevoir le lien" }).click();
  await expect(page.getByText("Si un compte existe avec cette adresse, un e-mail vient de partir.")).toBeVisible();
  const env = Object.fromEntries((await import("node:fs")).readFileSync(".env.local", "utf8").split("\n").filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
  const lien = await (await request.post(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/admin/generate_link`, {
    headers: { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` }, data: { type: "recovery", email } })).json();
  await page.goto(`/auth/retour?token_hash=${lien.hashed_token}&type=recovery`);
  await expect(page.getByRole("heading", { name: "Nouveau mot de passe" })).toBeVisible();
  await page.getByLabel("Nouveau mot de passe").fill("une autre phrase de passe");
  await page.getByLabel("Confirmez le mot de passe").fill("une phrase différente");
  await page.getByRole("button", { name: "Enregistrer le mot de passe" }).click();
  await expect(page.getByText("Les deux mots de passe ne sont pas identiques.")).toBeVisible();
  await page.getByLabel("Confirmez le mot de passe").fill("une autre phrase de passe");
  await page.getByRole("button", { name: "Enregistrer le mot de passe" }).click();
  await expect(page).toHaveURL(/\/tableau-de-bord/);
  // Le lien ne sert qu'une fois, et le nouveau mot de passe ouvre bien la session.
  await page.context().clearCookies();
  await page.goto(`/auth/retour?token_hash=${lien.hashed_token}&type=recovery`);
  await expect(page.getByText("Ce lien n'est plus valable")).toBeVisible();
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe").fill("une autre phrase de passe");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/tableau-de-bord/);
});

test("rapprochement bancaire : import d'un relevé, correspondances, doublons, annulation", async ({ page }) => {
  await inscrire(page, "Théo", `theo-${unique}@exemple.test`);
  await page.getByRole("checkbox").uncheck();
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  await ajouterLogement(page, "Studio A");
  await ajouterLogement(page, "Studio B");
  const jour = (moins: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(Date.now() - moins * 86400000));
  const fr = (iso: string) => iso.split("-").reverse().join("/");
  const fiches: Record<string, string> = {};
  for (const [prenom, nom, logement, loyer] of [["Camille", "Durand", "Studio A", "650"], ["Hugo", "Petit", "Studio B", "450"]] as const) {
    await page.goto("/locations");
    await page.getByLabel("Logement loué").selectOption((await page.locator("option", { hasText: logement }).getAttribute("value"))!);
    await page.getByLabel("Prénom du locataire").fill(prenom);
    await page.getByLabel("Nom du locataire", { exact: true }).fill(nom);
    await page.getByLabel("Date d'entrée").fill(jour(20));
    await page.getByLabel("Loyer mensuel hors charges (€)").fill(loyer);
    await page.getByRole("button", { name: "Créer la location" }).click();
    await expect(page).toHaveURL(/\/locations\/[0-9a-f-]{36}$/);
    fiches[nom] = page.url();
  }

  // Hugo a déjà été saisi à la main pour 300 € : l'entrée du relevé doit être signalée comme doublon probable.
  await page.goto(fiches.Petit);
  await page.getByLabel("Montant reçu (€)").fill("300");
  await page.getByLabel("Date du paiement").fill(jour(4));
  await page.getByRole("button", { name: "Enregistrer le paiement" }).click();
  await expect(page.getByText("Paiement enregistré.")).toBeVisible();

  const csv = ["Compte courant;FR76 0000", "Date;Libellé;Débit;Crédit",
    `${fr(jour(5))};VIR SEPA DURAND CAMILLE LOYER;;650,00`, `${fr(jour(4))};VIR PETIT;;300,00`,
    `${fr(jour(3))};CHEQUE 1234;;80,00`, `${fr(jour(2))};PRLV EDF;75,40;`].join("\r\n");
  const fichier = { name: "releve.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "latin1") };

  await page.getByRole("link", { name: "Rapprochement" }).click();
  await page.getByLabel("Fichier du relevé").setInputFiles(fichier);
  await page.getByRole("button", { name: "Importer le relevé" }).click();
  await expect(page.getByText("3 entrées d'argent importées. Rapprochez-les ci-dessous.")).toBeVisible();   // le prélèvement EDF est une dépense
  await expect(page.getByText("Correspondance sûre")).toHaveCount(1);
  await expect(page.getByText("Peut-être déjà saisi à la main")).toHaveCount(1);
  await capture(page, "39-rapprochement");

  // Le même relevé une seconde fois : rien ne s'ajoute.
  await page.getByLabel("Fichier du relevé").setInputFiles(fichier);
  await page.getByRole("button", { name: "Importer le relevé" }).click();
  await expect(page.getByText("Toutes les entrées de ce relevé étaient déjà importées")).toBeVisible();

  // Les entrées certaines se valident d'un clic ; les autres une par une.
  await page.getByRole("button", { name: "Rapprocher les 1 entrée certaine" }).click();
  await expect(page.getByText("1 paiement enregistré.")).toBeVisible();
  await expect(page).toHaveURL(/ok=lot/);
  // Le virement de 300 € ressemble à la saisie à la main : sans confirmation, la base refuse ; confirmé, il passe.
  const ligne = page.locator("li", { hasText: "VIR PETIT" });
  await ligne.getByLabel("C'est un autre paiement").uncheck();
  await ligne.getByRole("button", { name: "Rapprocher", exact: true }).click();
  await expect(ligne.getByText(/Doublon probable : un paiement de 300,00 €/)).toBeVisible();
  await ligne.getByLabel("C'est un autre paiement").check();
  await ligne.getByRole("button", { name: "Rapprocher", exact: true }).click();
  await expect(page.getByText("Paiement enregistré.")).toBeVisible();
  await page.locator("li", { hasText: "CHEQUE 1234" }).getByRole("button", { name: /^Ignorer/ }).click();   // le chèque sans rapport
  await expect(page.getByText("Rien à rapprocher.")).toBeVisible();
  await page.goto(fiches.Durand);
  await expect(page.getByText("650,00 € le", { exact: false }).first()).toBeVisible();
  await expect(page.getByText(/Relevé bancaire : VIR SEPA DURAND/)).toBeVisible();

  // Annuler le paiement remet l'entrée à rapprocher, et le tableau de bord le rappelle.
  await page.getByLabel(/Motif d'annulation du paiement de 650,00/).fill("erreur de rapprochement");
  await page.getByRole("button", { name: "Annuler ce paiement" }).click();
  await page.goto("/tableau-de-bord");
  await expect(page.getByText("1 entrée de votre relevé à rapprocher")).toBeVisible();
  await page.goto("/rapprochement");
  await expect(page.getByText("VIR SEPA DURAND CAMILLE LOYER").first()).toBeVisible();
  await expect(page.getByText("Correspondance sûre")).toHaveCount(1);
});

test("erreur de saisie : une location sans paiement se supprime, avec un paiement elle ne se supprime plus", async ({ page }) => {
  await inscrire(page, "Ugo", `ugo-${unique}@exemple.test`);
  await page.getByRole("checkbox").uncheck();
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  await ajouterLogement(page, "Studio des Lilas");
  const creer = async (loyer: string) => {
    await page.goto("/locations");
    await page.getByLabel("Nom du locataire", { exact: true }).fill("Moreau");
    await page.getByLabel("Date d'entrée").fill(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date()));
    await page.getByLabel("Loyer mensuel hors charges (€)").fill(loyer);
    await page.getByRole("button", { name: "Créer la location" }).click();
    await expect(page).toHaveURL(/\/locations\/[0-9a-f-]{36}$/);
  };
  await creer("6000");                                                  // une faute de frappe : 6 000 € au lieu de 600 €
  await page.getByText("Supprimer cette location pour la saisir à nouveau").click();
  await page.getByRole("button", { name: "Supprimer cette location" }).click();
  await expect(page.getByText("Cochez la case pour confirmer la suppression.")).toBeVisible();
  await page.getByLabel("Je confirme la suppression de cette location.").check();
  await page.getByRole("button", { name: "Supprimer cette location" }).click();
  await expect(page).toHaveURL(/\/locations$/);
  await creer("600");                                                   // le logement est libre : on recommence
  await page.getByLabel("Montant reçu (€)").fill("600");
  await page.getByRole("button", { name: "Enregistrer le paiement" }).click();
  await expect(page.getByText("Paiement enregistré.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Erreur de saisie ?" })).toHaveCount(0);   // un paiement existe : plus de suppression
});

test("synchronisation bancaire : consentement, lecture des virements, renouvellement, passage de nuit, offre gratuite", async ({ page, request }) => {
  const http = await import("node:http");
  const jour = (moins: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(Date.now() - moins * 86400000));
  let nouvelle = false, retiree = false;
  const appels: string[] = [];
  const lectures: { psu: boolean }[] = [];                    // une entrée par lecture d'opérations : l'utilisateur était-il présent ?
  let echeanceDemandee = "";
  // Banque simulée : même forme de réponses que l'agrégateur, sur deux pages, avec un débit et une opération en attente.
  const banque = http.createServer((req, res) => {
    const url = new URL(req.url!, "http://x");
    appels.push(`${req.method} ${url.pathname}`);
    const json = (o: unknown) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
    // Le site de la banque, où le bailleur donne son accord, puis renvoie vers Quittancio (autre domaine, comme en vrai).
    if (url.pathname === "/consentement") { res.writeHead(302, { location: `http://127.0.0.1:3000/api/banque/retour?state=${url.searchParams.get("state")}&code=code-test` }); return res.end(); }
    if (!req.headers.authorization?.startsWith("Bearer ey")) { res.writeHead(401); return res.end(); }
    let corps = "";
    req.on("data", (d) => (corps += d));
    req.on("end", () => {
      // La banque exige l'adresse et le navigateur de l'utilisateur ; elle accepte six mois de consentement.
      if (url.pathname === "/aspsps") return json({ aspsps: [{ name: "Banque de Test", country: "FR", psu_types: ["personal", "business"], maximum_consent_validity: 15552000, required_psu_headers: ["Psu-Ip-Address", "Psu-User-Agent"] }] });
      if (url.pathname === "/auth") { const b = JSON.parse(corps); echeanceDemandee = b.access.valid_until; return json({ url: `http://127.0.0.1:54399/consentement?state=${b.state}` }); }
      if (url.pathname === "/sessions") return json({ session_id: "s1", accounts: [{ uid: `acc-${appels.length}`, identification_hash: "hash-immuable", account_id: { iban: "FR7630006000011234567890189" }, name: "Compte courant" }] });
      if (/^\/accounts\/acc-\d+\/transactions$/.test(url.pathname)) {
        lectures.push({ psu: !!req.headers["psu-ip-address"] && !!req.headers["psu-user-agent"] });
        if (retiree) { res.writeHead(403, { "content-type": "application/json" }); return res.end(JSON.stringify({ message: "texte de la banque à ne jamais afficher", code: 403, error: "REVOKED_SESSION" })); }
        const credit = (ref: string, date: string, montant: string, nom: string, motif: string, status = "BOOK") => ({ entry_reference: ref, credit_debit_indicator: "CRDT", status, booking_date: date, transaction_amount: { amount: montant, currency: "EUR" }, debtor: { name: nom }, remittance_information: [motif] });
        if (url.searchParams.get("continuation_key") === "p2") return json({ transactions: [credit("R-2", jour(3), "80.00", "", "CHEQUE 1234"), credit("R-X", jour(2), "300.00", "PETIT", "EN ATTENTE", "PDNG"), ...(nouvelle ? [credit("R-3", jour(1), "45.00", "MARIE", "VIREMENT")] : [])] });
        return json({ continuation_key: "p2", transactions: [credit("R-1", jour(5), "650.00", "DURAND CAMILLE", "LOYER"), { credit_debit_indicator: "DBIT", status: "BOOK", booking_date: jour(4), transaction_amount: { amount: "75.40" } }] });
      }
      res.writeHead(404); res.end();
    });
  });
  await new Promise<void>((ok) => banque.listen(54399, "127.0.0.1", ok));
  try {
    await inscrire(page, "Clara", `clara-${unique}@exemple.test`);
    await page.getByText("Une agence").click();
    await page.getByLabel("2. Nom de votre compte").fill("Agence Clara");
    await page.getByRole("checkbox").uncheck();
    await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
    await ajouterLogement(page, "Studio A");
    await page.goto("/locations");
    await page.getByLabel("Prénom du locataire").fill("Camille");
    await page.getByLabel("Nom du locataire", { exact: true }).fill("Durand");
    await page.getByLabel("Date d'entrée").fill(jour(20));
    await page.getByLabel("Loyer mensuel hors charges (€)").fill("650");
    await page.getByRole("button", { name: "Créer la location" }).click();
    await expect(page).toHaveURL(/\/locations\/[0-9a-f-]{36}$/);

    // L'adresse du visiteur, telle que la transmet un serveur frontal : la banque simulée l'exige pour une lecture « en ligne ».
    await page.setExtraHTTPHeaders({ "x-forwarded-for": "203.0.113.7" });

    // Consentement : la banque (simulée) renvoie au site, qui lit tout de suite les 90 derniers jours.
    await page.goto("/rapprochement");
    await page.getByLabel("Votre banque").selectOption("Banque de Test");
    await page.getByRole("button", { name: "Connecter ma banque" }).click();
    await expect(page.getByText("Banque connectée.")).toBeVisible();
    // Consentement demandé pour la durée de la banque (180 jours, moins une journée de marge).
    expect(Math.round((new Date(echeanceDemandee).getTime() - Date.now()) / 86400000)).toBe(179);
    expect(lectures.at(-1)).toEqual({ psu: true });                              // le bailleur était présent : ses en-têtes sont transmis
    await expect(page.getByText("IBAN se terminant par 0189")).toBeVisible();
    await expect(page.getByText("Connectée", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "À rapprocher (2)" })).toBeVisible();      // le débit et l'opération en attente sont écartés
    await expect(page.getByText("Correspondance sûre")).toHaveCount(1);
    await capture(page, "40-synchro-bancaire");
    await page.getByRole("button", { name: "Rapprocher les 1 entrée certaine" }).click();
    await expect(page.getByText("1 paiement enregistré.")).toBeVisible();

    // Lecture à la demande : seule la nouvelle opération arrive.
    nouvelle = true;
    await page.getByRole("button", { name: "Lire maintenant" }).click();
    await expect(page.getByText("1 nouvelle entrée d'argent à rapprocher.")).toBeVisible();
    expect(lectures.at(-1)).toEqual({ psu: true });
    await page.getByRole("button", { name: "Lire maintenant" }).click();
    await expect(page.getByText("Aucune nouvelle entrée d'argent depuis la dernière lecture.")).toBeVisible();

    // L'utilisateur retire son accord auprès de sa banque : message clair (sans le texte de la banque), connexion expirée.
    retiree = true;
    await page.getByRole("button", { name: "Lire maintenant" }).click();
    await expect(page.getByText("L'autorisation a expiré ou a été retirée : reconnectez votre banque.").first()).toBeVisible();
    await expect(page.getByText("texte de la banque à ne jamais afficher")).toHaveCount(0);
    await expect(page.getByText("Autorisation expirée : les opérations ne sont plus lues")).toBeVisible();
    await page.goto("/tableau-de-bord");
    await expect(page.getByText("L'autorisation de Banque de Test a expiré")).toBeVisible();

    // Renouvellement : le nouveau consentement remplace l'ancien, et les mêmes opérations ne reviennent pas (référence de la banque).
    retiree = false;
    await page.goto("/rapprochement");
    await page.getByLabel("Votre banque").selectOption("Banque de Test");
    await page.getByRole("button", { name: "Renouveler l'autorisation" }).click();
    await expect(page.getByText("Banque connectée.")).toBeVisible();
    await expect(page.getByText("IBAN se terminant par 0189")).toHaveCount(1);
    await expect(page.getByRole("heading", { name: "À rapprocher (2)" })).toBeVisible();

    // Un lien de retour inventé ne mène à rien ; le passage de nuit exige son secret et ne relit rien de plus.
    await page.goto("/api/banque/retour?state=inventé-inventé-inventé-inventé&code=x");
    await expect(page.getByText("La connexion n'a pas pu aboutir")).toBeVisible();
    expect((await request.post("/api/cron/banque")).status()).toBe(401);
    const lecturesAvantNuit = lectures.length;
    const nuit = async () => (await request.post("/api/cron/banque", { headers: { authorization: "Bearer secret-local-de-developpement" } })).json();
    await nuit();                                                              // vide ce que des comptes d'essai d'autres parcours auraient en attente
    const bilanNuit = await nuit();
    expect(bilanNuit).toMatchObject({ echecs: 0, importees: 0 });              // rien de plus à lire : le dédoublonnage tient

    // Déconnexion : plus rien n'est lu.
    await page.goto("/rapprochement");
    await page.getByRole("button", { name: /^Déconnecter/ }).click();
    await expect(page.getByText("IBAN se terminant par 0189")).toHaveCount(0);
    expect((await nuit()).connexions).toBe(bilanNuit.connexions - 1);          // la connexion déconnectée n'est plus lue
    expect(lectures.slice(lecturesAvantNuit).every((l) => !l.psu)).toBe(true); // la lecture de nuit ne transmet jamais d'en-têtes d'utilisateur

    // Offre gratuite : aucune connexion, et l'agrégateur n'est même pas interrogé.
    await page.context().clearCookies();
    await inscrire(page, "Dani", `dani-${unique}@exemple.test`);
    await page.getByRole("checkbox").uncheck();
    await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
    const listes = appels.filter((a) => a.includes("aspsps")).length;
    await page.goto("/rapprochement");
    await expect(page.getByText("fait partie des offres Plus et Pro Agence.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Connecter ma banque" })).toHaveCount(0);
    expect(appels.filter((a) => a.includes("aspsps")).length).toBe(listes);
  } finally {
    await new Promise<void>((ok) => banque.close(() => ok()));
  }
});

test("parcours du locataire : où payer, lien par e-mail, avis d'échéance et quittance automatiques, affichage sur téléphone", async ({ page, browser, request }) => {
  const fs = await import("node:fs");
  const base = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
  const sql = (requete: string) => execFileSync("psql", [base, "-qAt", "-c", requete]).toString().trim();
  const jour = (moins: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(Date.now() - moins * 86400000));
  const courriels = () => (fs.existsSync(".courriels") ? fs.readdirSync(".courriels").map((f) => JSON.parse(fs.readFileSync(`.courriels/${f}`, "utf8"))) : []);
  const emailLocataire = `durand-${unique}@exemple.test`;
  fs.rmSync(".courriels", { recursive: true, force: true });

  await inscrire(page, "Eva", `eva-${unique}@exemple.test`);
  await page.getByText("Une agence").click();
  await page.getByLabel("2. Nom de votre compte").fill("Agence Eva");
  await page.getByRole("checkbox").uncheck();
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  await ajouterLogement(page, "Appartement des Lilas");
  await page.goto("/locations");
  await page.getByLabel("Prénom du locataire").fill("Camille");
  await page.getByLabel("Nom du locataire", { exact: true }).fill("Durand");
  await page.getByLabel("Adresse e-mail du locataire").fill(emailLocataire);
  await page.getByLabel("Date d'entrée").fill(jour(20));
  await page.getByLabel("Loyer mensuel hors charges (€)").fill("600");
  await page.getByLabel("Charges mensuelles (€)").fill("50");
  await page.getByRole("button", { name: "Créer la location" }).click();
  await expect(page).toHaveURL(/\/locations\/[0-9a-f-]{36}$/);
  const fiche = page.url(), bailId = fiche.split("/").pop()!;

  // Le bailleur s'identifie : sans adresse, la quittance ne dit pas qui la délivre.
  await page.goto("/tableau-de-bord");
  await expect(page.getByText("Renseignez votre adresse de bailleur")).toBeVisible();
  await page.goto("/parametres");
  await page.getByLabel("Adresse du bailleur").fill("12 rue du Bailleur");
  await page.getByLabel("Code postal du bailleur").fill("34500");
  await page.getByLabel("Ville du bailleur").fill("Béziers");
  await page.locator("form", { has: page.getByLabel("Ville du bailleur") }).getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Enregistré. Vos prochaines quittances et courriers portent ces informations.")).toBeVisible();

  // Le tableau de bord rappelle qu'il faut dire où les locataires paient ; l'IBAN invalide est refusé, le bon est chiffré.
  await page.goto("/tableau-de-bord");
  await expect(page.getByText("Indiquez où vos locataires paient")).toBeVisible();
  await page.goto("/parametres");
  await page.getByLabel("Titulaire du compte").first().fill("Agence Eva");
  await page.getByLabel("IBAN", { exact: true }).first().fill("FR76 3000 6000 0112 3456 7890 188");
  await page.getByRole("button", { name: "Enregistrer le compte" }).click();
  await expect(page.getByText("Cet IBAN n'est pas valide.")).toBeVisible();
  await page.getByLabel("IBAN", { exact: true }).first().fill("FR76 3000 6000 0112 3456 7890 189");
  await page.getByRole("button", { name: "Enregistrer le compte" }).click();
  await expect(page.getByText("Coordonnées enregistrées.")).toBeVisible();
  await expect(page.getByText("IBAN se terminant par 0189")).toBeVisible();
  expect(sql("select iban_chiffre from coordonnees_paiement order by updated_at desc limit 1")).not.toContain("3000 6000");   // jamais en clair en base
  await page.goto("/tableau-de-bord");
  await expect(page.getByText("Indiquez où vos locataires paient")).toHaveCount(0);

  // Envois automatiques : avis jusqu'à 15 jours avant, quittance dès le loyer soldé.
  await page.goto("/parametres");
  await page.getByLabel("Envoyer l'avis d'échéance avant la date du loyer").check();
  await page.getByLabel("Jours avant l'échéance").fill("15");
  await page.getByLabel("Envoyer la quittance dès que le loyer est payé en totalité").check();
  await page.locator("form", { has: page.getByLabel("Jours avant l'échéance") }).getByRole("button", { name: "Enregistrer", exact: true }).click();
  await expect(page.getByText("Réglage enregistré. Le premier passage aura lieu cette nuit.")).toBeVisible();
  await expect(page.getByText("Avis d'échéance 15 jours avant")).toBeVisible();
  await expect(page.getByText("Quittance automatique", { exact: true })).toBeVisible();
  await capture(page, "41-parametres-envois");

  // Le lien de l'espace part par e-mail ; le locataire y trouve où payer, déchiffré par le serveur.
  await page.goto(fiche);
  await page.getByRole("button", { name: "Créer le lien d'accès" }).click();
  await expect(page.getByText(`Lien envoyé à ${emailLocataire}.`)).toBeVisible();
  const lien = (await page.getByText(/Lien envoyé à/).textContent())!.match(/https?:\/\/\S+\/espace\/[A-Za-z0-9_-]+/)![0];
  const mailEspace = courriels().find((m) => m.a === emailLocataire && /espace locataire/.test(m.objet));
  expect(mailEspace.texte).toContain(lien);
  const visiteur = await (await browser.newContext({ locale: "fr-FR", timezoneId: "Europe/Paris" })).newPage();
  await visiteur.goto(lien);
  await expect(visiteur.getByRole("heading", { name: "Pour payer votre loyer" })).toBeVisible();
  await expect(visiteur.getByText("FR76 3000 6000 0112 3456 7890 189")).toBeVisible();
  await expect(visiteur.getByText("Agence Eva").first()).toBeVisible();
  await visiteur.screenshot({ path: `${CAPTURES}/42-espace-payer.png`, fullPage: true });

  // Le premier loyer est payé en totalité ; l'échéance suivante tombe dans 4 jours (données ajustées pour ne pas dépendre de la date du jour).
  await page.goto(fiche);
  await page.getByLabel("Montant reçu (€)").fill("650");
  await page.getByRole("button", { name: "Enregistrer le paiement" }).click();
  await expect(page.getByText("Paiement enregistré.")).toBeVisible();
  sql(`update reglages_envois set actif_depuis = current_date - 60 where organisation_id = (select organisation_id from baux where id = '${bailId}')`);
  sql(`update echeances set date_echeance = current_date + 4 where id = (select id from echeances where bail_id = '${bailId}' and nature = 'loyer' order by periode_debut desc limit 1)`);

  // Passage de nuit : un seul appel envoie l'avis et la quittance ; une seconde nuit ne renvoie rien.
  const nuit = async () => (await request.post("/api/cron/quotidien", { headers: { authorization: "Bearer secret-local-de-developpement" } })).json();
  expect((await request.post("/api/cron/quotidien")).status()).toBe(401);
  const premier = await nuit();
  expect(premier.envois.erreur).toBeUndefined();
  expect(premier.envois.avis).toBeGreaterThanOrEqual(1);
  expect(premier.envois.quittances).toBeGreaterThanOrEqual(1);
  const messages = courriels().filter((m) => m.a === emailLocataire);
  const avis = messages.find((m) => /^Avis d'échéance/.test(m.objet)), quittance = messages.find((m) => /^Votre quittance/.test(m.objet));
  expect(avis.texte).toContain("IBAN : FR76 3000 6000 0112 3456 7890 189");
  expect(avis.texte).toMatch(/Il vous reste [\d  ]+,\d{2} € à payer\./);             // le trop-perçu du premier mois s'impute sur le suivant : le reste est déjà réduit
  expect(avis.piece).toBeNull();
  expect(avis.repondreA).toBe(`eva-${unique}@exemple.test`);
  expect(quittance.piece).toMatch(/\.pdf$/);
  expect(quittance.octets).toBeGreaterThan(1000);
  const second = await nuit();
  expect(second.envois).toMatchObject({ avis: 0, quittances: 0, echecs: 0 });
  expect(courriels().filter((m) => m.a === emailLocataire).length).toBe(messages.length);   // rien n'est parti deux fois
  await page.goto(fiche);
  await expect(page.getByText(/Avis d'échéance : loyer/).first()).toBeVisible();            // chaque envoi est tracé sur la fiche

  // La quittance, relue mot à mot : qui la délivre, à qui, pour quoi, le détail loyer et charges (loi du 6 juillet 1989, art. 21).
  const pdf = await page.request.get((await page.getByRole("link", { name: /^Quittance/ }).first().getAttribute("href"))!);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  fs.writeFileSync("/tmp/quittance-parcours.pdf", await pdf.body());
  const texte = execFileSync("pdftotext", ["-layout", "/tmp/quittance-parcours.pdf", "-"]).toString();
  expect(texte).toContain("Agence Eva");
  expect(texte).toContain("12 rue du Bailleur");
  expect(texte).toContain("34500 Béziers");
  expect(texte).toMatch(/Camille Durand/);
  expect(texte).toContain("Quittance de loyer");
  expect(texte).toMatch(/déclare avoir reçu de\s+Camille Durand la somme de 476,67 €/);
  expect(texte).toMatch(/Loyer\s+\d+,\d{2} €/);
  expect(texte).toMatch(/Provision pour charges\s+\d+,\d{2} €/);
  expect(texte).toMatch(/Total\s+476,67 €/);
  expect(texte).toMatch(/novembre 2026/);

  // Affichage sur téléphone : aucun écran ne déborde de la largeur.
  await page.setViewportSize({ width: 390, height: 844 });
  for (const chemin of ["/tableau-de-bord", "/biens", "/locations", fiche.replace(/^https?:\/\/[^/]+/, ""), "/loyers", "/rapprochement", "/rapports", "/parametres", "/departs", "/depenses"]) {
    await page.goto(chemin);
    const debordement = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(debordement, `${chemin} déborde de ${debordement}px sur téléphone`).toBeLessThanOrEqual(1);
  }
  await visiteur.setViewportSize({ width: 390, height: 844 });
  await visiteur.goto(lien);
  expect(await visiteur.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

test("espace de documents : PDF légers seulement, espace limité par offre, accès cloisonné", async ({ page, browser, request }) => {
  const { PDFDocument } = await import("pdf-lib");
  const base = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
  const sql = (requete: string) => execFileSync("psql", [base, "-qAt", "-c", requete]).toString().trim();
  const unPdf = async (texte: string) => { const d = await PDFDocument.create(); d.addPage().drawText(texte); return Buffer.from(await d.save()); };
  const bail = await unPdf("Bail de location");
  const quotaInitial = sql("select stockage_max_octets from plans where code = 'gratuit'");

  await inscrire(page, "Hana", `hana-${unique}@exemple.test`);
  await page.getByRole("checkbox").uncheck();
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  await ajouterLogement(page, "Studio des Lilas");
  await page.goto("/locations");
  await page.getByLabel("Nom du locataire", { exact: true }).fill("Durand");
  await page.getByLabel("Date d'entrée").fill(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date()));
  await page.getByLabel("Loyer mensuel hors charges (€)").fill("600");
  await page.getByRole("button", { name: "Créer la location" }).click();
  await expect(page).toHaveURL(/\/locations\/[0-9a-f-]{36}$/);
  const fiche = page.url();

  try {
    await page.getByRole("link", { name: "Documents" }).click();
    await expect(page.getByText("0 o utilisés sur 10 Mo")).toBeVisible();

    // Un PDF léger se dépose, rattaché à la location, et se retrouve sur sa fiche.
    const depot = async (nom: string, contenu: Buffer, type = "application/pdf") => {
      await page.getByLabel("Fichier PDF").setInputFiles({ name: nom, mimeType: type, buffer: contenu });
      await page.getByLabel("Type de document").selectOption("bail");
      await page.getByLabel("Rattaché à").selectOption((await page.locator("option", { hasText: "Durand, Studio" }).getAttribute("value"))!);
      await page.getByRole("button", { name: "Déposer le document" }).click();
    };
    await depot("Bail Durand.pdf", bail);
    await expect(page.getByText("« Bail Durand.pdf » est déposé.")).toBeVisible();
    await expect(page.getByText(/Bail, \d+ o, déposé le|Bail .* o, déposé le/).first()).toBeVisible();
    await capture(page, "43-documents");
    const lien = (await page.getByRole("link", { name: /^Télécharger Bail Durand\.pdf/ }).getAttribute("href"))!;
    const reponse = await page.request.get(lien);
    expect(reponse.status()).toBe(200);
    expect(reponse.headers()["content-type"]).toBe("application/pdf");
    expect(reponse.headers()["content-disposition"]).toContain("attachment");
    expect(reponse.headers()["content-security-policy"]).toContain("sandbox");
    expect(reponse.headers()["x-content-type-options"]).toBe("nosniff");
    expect(Buffer.compare(await reponse.body(), bail)).toBe(0);                          // le fichier revient octet pour octet
    await page.goto(fiche);
    await expect(page.getByRole("heading", { name: "Documents de la location" })).toBeVisible();
    await expect(page.locator("#documents").getByText("Bail Durand.pdf").first()).toBeVisible();

    // Ce qui n'est pas un PDF léger et sûr est refusé.
    await page.goto("/documents");
    await depot("faux.pdf", Buffer.from("ceci n'est pas un pdf"));
    await expect(page.getByText("Seuls les fichiers PDF sont acceptés. Ce fichier n'en est pas un.")).toBeVisible();
    await depot("piege.pdf", Buffer.from("%PDF-1.4\n1 0 obj << /S /JavaScript /JS (app.alert(1)) >> endobj\n%%EOF"));
    await expect(page.getByText(/contient du contenu actif/)).toBeVisible();
    // Un fichier trop lourd ne part même pas : le navigateur le refuse dès le choix, avant tout envoi.
    await page.getByLabel("Fichier PDF").setInputFiles({ name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(2 * 1024 * 1024 + 10, 65)]) });
    await expect(page.getByRole("alert").filter({ hasText: "dépasse la limite de 2 Mo" })).toBeVisible();
    await page.getByLabel("Fichier PDF").setInputFiles({ name: "enorme.pdf", mimeType: "application/pdf", buffer: Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(5 * 1024 * 1024, 65)]) });
    await expect(page.getByRole("alert").filter({ hasText: "dépasse la limite de 2 Mo" })).toBeVisible();
    await expect(page.getByText("« enorme.pdf » est déposé.")).toHaveCount(0);

    // L'espace de l'offre est une limite ferme : réglée à 1,2 Ko, un second PDF est refusé.
    sql(`update plans set stockage_max_octets = ${bail.length + 400} where code = 'gratuit'`);
    await page.goto("/documents");
    await depot("Deuxieme.pdf", await unPdf("Second document avec un texte un peu plus long pour dépasser."));
    await expect(page.getByText(/Votre espace de documents est plein/)).toBeVisible();
    sql(`update plans set stockage_max_octets = ${quotaInitial} where code = 'gratuit'`);

    // Les documents d'un compte ne sont jamais accessibles à un autre.
    const autre = await (await browser.newContext({ locale: "fr-FR" })).newPage();
    await inscrire(autre, "Ivan", `ivan-${unique}@exemple.test`);
    expect((await autre.request.get(lien)).status()).toBe(404);
    expect((await request.get(lien)).headers()["content-type"]).not.toContain("application/pdf");   // ni sans connexion (renvoyé vers la page de connexion)

    // Sur téléphone, rien ne déborde ; supprimer libère l'espace.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/documents");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    await page.getByRole("button", { name: /^Supprimer Bail Durand\.pdf/ }).click();
    await expect(page.getByText("Aucun document pour l'instant.")).toBeVisible();
    await expect(page.getByText("0 o utilisés sur 10 Mo")).toBeVisible();
  } finally {
    sql(`update plans set stockage_max_octets = ${quotaInitial} where code = 'gratuit'`);   // les autres parcours comptent sur l'espace d'origine
  }
});

test("partage du bail avec le locataire : seulement ce qui est partagé, seulement sa location, retrait immédiat", async ({ page, browser }) => {
  const { PDFDocument } = await import("pdf-lib");
  const unPdf = async (texte: string) => { const d = await PDFDocument.create(); d.addPage().drawText(texte); return Buffer.from(await d.save()); };
  const bail = await unPdf("Bail de location Durand"), interne = await unPdf("Note interne");
  const jour = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());

  await inscrire(page, "Jade", `jade-${unique}@exemple.test`);
  await page.getByText("Une agence").click();
  await page.getByLabel("2. Nom de votre compte").fill("Agence Jade");
  await page.getByRole("checkbox").uncheck();
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  const liens: Record<string, string> = {};
  for (const [nom, logement] of [["Durand", "Studio A"], ["Petit", "Studio B"]] as const) {
    await ajouterLogement(page, logement);
    await page.goto("/locations");
    await page.getByLabel("Logement loué").selectOption((await page.locator("option", { hasText: logement }).getAttribute("value"))!);
    await page.getByLabel("Nom du locataire", { exact: true }).fill(nom);
    await page.getByLabel("Date d'entrée").fill(jour);
    await page.getByLabel("Loyer mensuel hors charges (€)").fill("600");
    await page.getByRole("button", { name: "Créer la location" }).click();
    await expect(page).toHaveURL(/\/locations\/[0-9a-f-]{36}$/);
    await page.getByRole("button", { name: "Créer le lien d'accès" }).click();
    liens[nom] = (await page.getByText(/Lien à transmettre au locataire/).textContent())!.match(/https?:\/\/\S+\/espace\/[A-Za-z0-9_-]+/)![0];
  }

  // Le bailleur dépose le bail en le partageant, et une note interne qu'il ne partage pas.
  await page.goto("/documents");
  const depot = async (nom: string, contenu: Buffer, type: string, partage: boolean) => {
    await page.getByLabel("Fichier PDF").setInputFiles({ name: nom, mimeType: "application/pdf", buffer: contenu });
    await page.getByLabel("Type de document").selectOption(type);
    await page.getByLabel("Rattaché à").selectOption((await page.locator("option", { hasText: "Durand, Studio A" }).getAttribute("value"))!);
    if (partage) await page.getByLabel(/Partager avec le locataire/).check();
    await page.getByRole("button", { name: "Déposer le document" }).click();
    await expect(page.getByText(`« ${nom} » est déposé.`)).toBeVisible();
  };
  await depot("Bail Durand.pdf", bail, "bail", true);
  await depot("Note interne.pdf", interne, "autre", false);
  await expect(page.getByText("Partagé avec le locataire", { exact: true })).toHaveCount(1);
  const idNote = (await page.getByRole("link", { name: /^Télécharger Note interne\.pdf/ }).getAttribute("href"))!.split("/")[2];
  const idBail = (await page.getByRole("link", { name: /^Télécharger Bail Durand\.pdf/ }).getAttribute("href"))!.split("/")[2];

  // Le locataire Durand voit le bail, le télécharge intact ; pas la note, même en devinant son identifiant.
  const durand = await (await browser.newContext({ locale: "fr-FR" })).newPage();
  const jetonDurand = liens.Durand.split("/espace/")[1], origine = new URL(liens.Durand).origin;
  await durand.goto(liens.Durand);
  await expect(durand.getByRole("heading", { name: "Vos documents" })).toBeVisible();
  await expect(durand.getByText("Bail Durand.pdf").first()).toBeVisible();
  await expect(durand.getByText("Note interne.pdf")).toHaveCount(0);
  await durand.screenshot({ path: `${CAPTURES}/44-espace-documents.png`, fullPage: true });
  const hrefBail = (await durand.getByRole("link", { name: /^Télécharger Bail Durand\.pdf/ }).getAttribute("href"))!;
  const pdf = await durand.request.get(origine + hrefBail);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect(pdf.headers()["content-disposition"]).toContain("attachment");
  expect(pdf.headers()["content-security-policy"]).toContain("sandbox");
  expect(Buffer.compare(await pdf.body(), bail)).toBe(0);
  expect((await durand.request.get(`${origine}/espace/${jetonDurand}/documents/${idNote}`)).status()).toBe(404);

  // Le locataire Petit ne voit rien de Durand, même avec l'identifiant exact de son bail.
  const petit = await (await browser.newContext({ locale: "fr-FR" })).newPage();
  const jetonPetit = liens.Petit.split("/espace/")[1];
  await petit.goto(liens.Petit);
  await expect(petit.getByRole("heading", { name: "Vos documents" })).toHaveCount(0);
  expect((await petit.request.get(`${origine}/espace/${jetonPetit}/documents/${idBail}`)).status()).toBe(404);

  // Retirer le partage est immédiat : le lien du document ne marche plus. Le rétablir depuis la fiche de la location le rend.
  await page.getByRole("button", { name: /^Retirer le partage Bail Durand\.pdf/ }).click();
  await expect(page.getByText("Partagé avec le locataire", { exact: true })).toHaveCount(0);
  expect((await durand.request.get(origine + hrefBail)).status()).toBe(404);
  await durand.reload();
  await expect(durand.getByRole("heading", { name: "Vos documents" })).toHaveCount(0);
  await page.goto("/locations");
  await page.getByRole("link", { name: "Durand" }).click();
  await page.getByRole("button", { name: /^Partager avec le locataire Bail Durand\.pdf/ }).click();
  await expect(page.locator("#documents").getByText("Partagé avec le locataire", { exact: true })).toBeVisible();
  expect((await durand.request.get(origine + hrefBail)).status()).toBe(200);
});

test("liaison Signabail et Constatio : le bail signé et l'état des lieux arrivent seuls dans les documents", async ({ page, request }) => {
  const { PDFDocument } = await import("pdf-lib");
  const unPdf = async (texte: string) => { const d = await PDFDocument.create(); d.addPage().drawText(texte); return Buffer.from(await d.save()); };
  const SECRET_S = "secret-signabail-de-developpement", SECRET_C = "secret-constatio-de-developpement";
  const email = `lola-${unique}@exemple.test`;
  const envoyer = async (message: object, secret = SECRET_S, t?: number) => {
    const corps = JSON.stringify(message);
    return request.post("/api/liaison/documents", { data: corps, headers: { "content-type": "application/json", "x-partenaire-signature": signerMessage(secret, corps, t) } });
  };
  const bailSigne = async (id: string, extra: object = {}, pdf?: Buffer) => ({
    id, source: "signabail", type: "bail.signe", test: false, cree_le: new Date().toISOString(), compte: { id: `ws-${unique}`, email },
    logement: { adresse: "3 rue de la Paix", code_postal: "69001", ville: "Lyon" }, locataires: [{ prenom: "Camille", nom: "Durand" }],
    document: { nom: "Bail Durand signé.pdf", pdf_base64: (pdf ?? (await unPdf("Bail signé"))).toString("base64") }, ...extra,
  });

  await inscrire(page, "Lola", email);
  await page.getByRole("checkbox").uncheck();
  await page.getByRole("button", { name: "Ouvrir mon espace" }).click();
  await ajouterLogement(page, "Studio des Lilas");                         // 3 rue de la Paix, 69001 Lyon
  await page.goto("/locations");
  await page.getByLabel("Nom du locataire", { exact: true }).fill("Durand");
  await page.getByLabel("Date d'entrée").fill(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date()));
  await page.getByLabel("Loyer mensuel hors charges (€)").fill("600");
  await page.getByRole("button", { name: "Créer la location" }).click();
  await expect(page).toHaveURL(/\/locations\/[0-9a-f-]{36}$/);
  const fiche = page.url();

  // Sans l'accord du titulaire, le message n'est pas reçu (l'expéditeur réessaiera) ; avec une mauvaise signature, il est refusé.
  expect(await (await envoyer(await bailSigne("sb-1"))).json()).toEqual({ statut: "inconnu" });
  const corps = JSON.stringify(await bailSigne("sb-x"));
  expect((await request.post("/api/liaison/documents", { data: corps, headers: { "content-type": "application/json" } })).status()).toBe(401);
  expect((await envoyer(await bailSigne("sb-x"), "mauvais-secret")).status()).toBe(401);
  expect((await envoyer(await bailSigne("sb-x"), SECRET_C)).status()).toBe(401);                 // le secret de Constatio ne signe pas pour Signabail
  expect((await envoyer(await bailSigne("sb-x"), SECRET_S, Date.now() - 10 * 60_000)).status()).toBe(401);   // message trop ancien : rejeu refusé
  expect((await envoyer({ ...(await bailSigne("sb-x")), compte: { id: "x", email: "pas-un-email" } })).status()).toBe(400);
  expect((await request.post("/api/liaison/documents", { data: "pas du json", headers: { "x-partenaire-signature": "t=1,v1=" + "0".repeat(64) } })).status()).toBe(400);

  // Le titulaire active la liaison et le partage automatique.
  await page.goto("/parametres");
  await expect(page.getByText(email).first()).toBeVisible();
  await page.getByLabel("Recevoir mes baux signés avec Signabail").check();
  await page.getByLabel("Recevoir mes états des lieux faits avec Constatio").check();
  await page.getByLabel("Les partager aussitôt avec le locataire").check();
  await page.locator("form", { has: page.getByLabel("Recevoir mes baux signés avec Signabail") }).getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Les prochains documents arriveront tout seuls dans « Documents ».")).toBeVisible();

  // Le bail signé arrive, rattaché à la location, partagé ; le même message ne se reçoit pas deux fois.
  const bail = await (await envoyer(await bailSigne("sb-1"))).json();
  expect(bail).toMatchObject({ statut: "recu", rattache_a: "location" });
  expect(await (await envoyer(await bailSigne("sb-1"))).json()).toEqual({ statut: "deja" });
  await page.goto("/documents");
  await expect(page.getByText("Bail Durand signé.pdf").first()).toBeVisible();
  await expect(page.getByText("Partagé avec le locataire", { exact: true })).toBeVisible();
  await expect(page.locator("#liste").getByText("Durand, Studio des Lilas")).toBeVisible();
  await page.goto(fiche);
  await expect(page.locator("#documents").getByText("Bail Durand signé.pdf").first()).toBeVisible();

  // L'état des lieux de Constatio arrive de la même façon, rangé à part.
  const edl = await (await envoyer({
    id: "constatio-edl-1", source: "constatio", type: "edl.termine", test: false, compte: { id: `org-${unique}`, email },
    logement: { adresse: "3, rue de la Paix", code_postal: "69001" }, locataires: [{ nom: "DURAND" }],
    document: { nom: "État des lieux d'entrée.pdf", pdf_base64: (await unPdf("EDL")).toString("base64") },
  }, SECRET_C)).json();
  expect(edl).toMatchObject({ statut: "recu", rattache_a: "location" });
  await page.goto("/documents?categorie=etat_des_lieux");
  await expect(page.getByText("État des lieux d'entrée.pdf").first()).toBeVisible();

  // Un PDF piégé est refusé et le titulaire le voit ; un message d'essai et un compte inconnu ne laissent rien.
  expect(await (await envoyer(await bailSigne("sb-2", {}, Buffer.from("%PDF-1.4\n1 0 obj << /S /JavaScript /JS (x) >> endobj")))).json()).toMatchObject({ statut: "refuse" });
  expect(await (await envoyer(await bailSigne("sb-3", { test: true }))).json()).toEqual({ statut: "ignore" });
  expect(await (await envoyer(await bailSigne("sb-4", { compte: { id: "ws-autre", email: `autre-${unique}@exemple.test` } }))).json()).toEqual({ statut: "inconnu" });
  await page.goto("/tableau-de-bord");
  await expect(page.getByText("1 document de Signabail ou Constatio n'a pas pu être enregistré")).toBeVisible();
  await page.goto("/parametres");
  await expect(page.getByText("contient du contenu actif")).toBeVisible();
  await expect(page.getByText("Refusé", { exact: true })).toBeVisible();
  await expect(page.getByText("Reçu", { exact: true })).toHaveCount(2);
  await capture(page, "45-liaison");
});
