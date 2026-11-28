// Texte des e-mails qui accompagnent un document. Le message est court : tout est dans la pièce jointe.
import { euros } from "./argent";
import { periodeLisible } from "./dates";
import { NOM_PRODUIT } from "./produit";

export type Courriel = { objet: string; texte: string };
export const adresseValable = (a: string) => a.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a);

const pied = (bailleur: string) => `Cordialement,\n${bailleur}\n\n--\nMessage envoyé par ${bailleur} avec ${NOM_PRODUIT}. Pour lui répondre, répondez à ce message.`;

export function courrielQuittance(d: { bailleur: string; logement: string; periodeDebut: string; periodeFin: string; quittance: boolean }): Courriel {
  const periode = periodeLisible(d.periodeDebut, d.periodeFin);
  const nom = d.quittance ? "quittance de loyer" : "reçu de paiement";
  return {
    objet: `Votre ${nom}, ${periode}`,
    texte: `Bonjour,\n\nVous trouverez ci-joint votre ${nom} pour ${periode}, pour le logement situé ${d.logement}.\n\n${pied(d.bailleur)}`,
  };
}

export function courrielRelance(d: { bailleur: string; logement: string; titre: string; resteCents: number }): Courriel {
  return {
    objet: d.titre,
    texte: `Bonjour,\n\nVous trouverez ci-joint un courrier au sujet du loyer du logement situé ${d.logement}. Il reste dû ${euros(d.resteCents)} à ce jour.\n\nSi vous avez réglé entre-temps, ne tenez pas compte de ce message.\n\n${pied(d.bailleur)}`,
  };
}

export type ReglageSmtp = { hote: string; port: number; utilisateur: string; motDePasse: string; expediteur: string };

/** Lit le réglage SMTP dans l'environnement ; rien si l'envoi n'est pas configuré. */
export function reglageSmtp(env: Record<string, string | undefined>): ReglageSmtp | null {
  const utilisateur = env.SMTP_UTILISATEUR?.trim(), motDePasse = env.SMTP_MOT_DE_PASSE;
  if (!utilisateur || !motDePasse) return null;
  const port = Number(env.SMTP_PORT ?? 465);
  return { hote: env.SMTP_HOTE?.trim() || "smtp.hostinger.com", port: Number.isInteger(port) && port > 0 ? port : 465, utilisateur, motDePasse,
    expediteur: env.COURRIEL_EXPEDITEUR?.trim() || utilisateur };
}

/** Le nom affiché de l'expéditeur : celui du bailleur, sans rien qui puisse casser un en-tête. */
export const nomExpediteur = (bailleur: string) => `${bailleur.replace(/[\r\n"<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80)} via ${NOM_PRODUIT}`;
