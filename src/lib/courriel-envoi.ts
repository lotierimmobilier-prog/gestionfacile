import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import nodemailer from "nodemailer";
import { nomExpediteur, reglageSmtp, type Courriel } from "./courriel";

export type Envoi = Courriel & { a: string; bailleur: string; repondreA?: string | null; piece?: { nom: string; contenu: Uint8Array } };

/**
 * Envoie un e-mail avec sa pièce jointe par le SMTP réglé dans l'environnement.
 * Le message part de la boîte du produit, au nom du bailleur ; les réponses lui reviennent (Reply-To).
 * Sans réglage SMTP : en développement, si COURRIELS_DOSSIER est défini, le message est déposé dans ce
 * dossier au lieu de partir (essais) ; sinon l'envoi est refusé.
 */
export async function envoyerCourriel(e: Envoi): Promise<{ reussi: boolean; nonConfigure?: boolean }> {
  const smtp = reglageSmtp(process.env);
  if (!smtp) {
    const dossier = process.env.COURRIELS_DOSSIER;
    if (!dossier || process.env.NODE_ENV === "production") return { reussi: false, nonConfigure: true };
    await mkdir(dossier, { recursive: true });
    await writeFile(path.join(dossier, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`),
      JSON.stringify({ a: e.a, de: nomExpediteur(e.bailleur), repondreA: e.repondreA ?? null, objet: e.objet, texte: e.texte, piece: e.piece?.nom ?? null, octets: e.piece?.contenu.length ?? 0 }, null, 2));
    return { reussi: true };
  }
  try {
    const transport = nodemailer.createTransport({ host: smtp.hote, port: smtp.port, secure: smtp.port === 465, auth: { user: smtp.utilisateur, pass: smtp.motDePasse } });
    await transport.sendMail({
      from: { name: nomExpediteur(e.bailleur), address: smtp.expediteur }, to: e.a, replyTo: e.repondreA || undefined,
      subject: e.objet.replace(/[\r\n]+/g, " "), text: e.texte,
      attachments: e.piece ? [{ filename: e.piece.nom, content: Buffer.from(e.piece.contenu), contentType: "application/pdf" }] : [],
    });
    return { reussi: true };
  } catch (erreur) {
    // Jamais le mot de passe ni le message complet dans les journaux : le code d'erreur suffit.
    console.error("envoi e-mail", (erreur as { code?: string }).code ?? "erreur");
    return { reussi: false };
  }
}
