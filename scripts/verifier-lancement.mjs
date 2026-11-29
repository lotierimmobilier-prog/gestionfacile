// Contrôle avant lancement : toutes les variables d'environnement nécessaires sont-elles réglées ?
// Usage : npm run verifier:lancement   (lit l'environnement courant ; aucune valeur n'est affichée)
const OBLIGATOIRES = {
  "Base de données": ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"],
  "Site": ["NEXT_PUBLIC_URL_SITE", "CLE_CHIFFREMENT", "CRON_SECRET"],
  "E-mails": ["SMTP_UTILISATEUR", "SMTP_MOT_DE_PASSE"],
  "Pages légales": ["EDITEUR_RAISON_SOCIALE", "EDITEUR_FORME_JURIDIQUE", "EDITEUR_SIREN", "EDITEUR_ADRESSE", "EDITEUR_DIRECTEUR_PUBLICATION", "EDITEUR_CONTACT", "HEBERGEUR_NOM", "HEBERGEUR_ADRESSE"],
};
const e = process.env;
const defauts = [];
for (const [groupe, cles] of Object.entries(OBLIGATOIRES)) {
  for (const cle of cles) if (!e[cle]?.trim()) defauts.push(`${groupe} : ${cle} n'est pas réglée`);
}
if (e.CLE_CHIFFREMENT && !/^[0-9a-f]{64}$/i.test(e.CLE_CHIFFREMENT)) defauts.push("Site : CLE_CHIFFREMENT doit compter 64 caractères hexadécimaux (openssl rand -hex 32)");
if (e.CRON_SECRET && e.CRON_SECRET.length < 32) defauts.push("Site : CRON_SECRET est trop court (32 caractères au moins)");
if (e.NEXT_PUBLIC_URL_SITE && !e.NEXT_PUBLIC_URL_SITE.startsWith("https://")) defauts.push("Site : NEXT_PUBLIC_URL_SITE doit commencer par https://");
if (e.NEXT_PUBLIC_SUPABASE_URL && /127\.0\.0\.1|localhost/.test(e.NEXT_PUBLIC_SUPABASE_URL)) defauts.push("Base de données : NEXT_PUBLIC_SUPABASE_URL pointe sur la machine locale");
if (e.COURRIELS_DOSSIER) defauts.push("E-mails : COURRIELS_DOSSIER ne doit pas être réglée en production");

if (defauts.length) {
  console.error(`Lancement impossible, ${defauts.length} point(s) à régler :\n` + defauts.map((d) => `  - ${d}`).join("\n"));
  process.exit(1);
}
console.log("Toutes les variables nécessaires au lancement sont réglées.");
