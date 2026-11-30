// Texte des e-mails qui accompagnent un document. Le message est court : tout est dans la pièce jointe.
import { euros } from "./argent";
import { dateLongue, dePeriode, periodeLisible } from "./dates";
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

/** « FR76 3000 6000 0112 3456 7890 189 » : l'IBAN par groupes de quatre, comme sur un relevé d'identité bancaire. */
export const formaterIban = (iban: string) => iban.replace(/\s+/g, "").toUpperCase().replace(/(.{4})/g, "$1 ").trim();

export type Paiement = { titulaire: string; iban: string; banque?: string | null } | null;

/** Où et comment payer : le titulaire, l'IBAN, et la référence à indiquer pour que le virement soit reconnu. */
const blocPaiement = (p: Paiement, reference: string) => p
  ? `\n\nPour payer par virement :\n- Titulaire du compte : ${p.titulaire}${p.banque ? `\n- Banque : ${p.banque}` : ""}\n- IBAN : ${formaterIban(p.iban)}\n- Référence à indiquer : ${reference}`
  : "";

/** L'avis d'échéance : ce qui est à payer, pour quand, et où. Il part quelques jours avant la date. */
export function courrielAvis(d: { bailleur: string; logement: string; periodeDebut: string; periodeFin: string; dateEcheance: string; loyerCents: number; chargesCents: number; resteCents: number; paiement: Paiement }): Courriel {
  const periode = periodeLisible(d.periodeDebut, d.periodeFin), du = euros(d.resteCents);
  const detail = d.chargesCents > 0 ? ` (loyer ${euros(d.loyerCents)} et charges ${euros(d.chargesCents)})` : "";
  return {
    objet: `Avis d'échéance : loyer ${periode.startsWith("du ") ? periode : `de ${periode}`}, ${du} à régler avant le ${dateLongue(d.dateEcheance)}`,
    texte: `Bonjour,\n\nVotre loyer ${periode.startsWith("du ") ? periode : `de ${periode}`}${detail} est à régler avant le ${dateLongue(d.dateEcheance)}, pour le logement situé ${d.logement}. Il vous reste ${du} à payer.${blocPaiement(d.paiement, `Loyer ${periode}`)}\n\nSi vous avez déjà payé, ne tenez pas compte de ce message.\n\n${pied(d.bailleur)}`,
  };
}

/** Le lien personnel de l'espace du locataire (il n'est montré qu'une fois : l'e-mail est le moyen de le lui remettre). */
export function courrielEspace(d: { bailleur: string; lien: string }): Courriel {
  return {
    objet: `${d.bailleur} vous ouvre votre espace locataire`,
    texte: `Bonjour,\n\n${d.bailleur} vous ouvre votre espace locataire : vous y retrouvez vos loyers, ce qu'il reste à payer, et vous téléchargez vos quittances quand vous en avez besoin.\n\nVotre lien personnel :\n${d.lien}\n\nCe lien vous est personnel : ne le transmettez pas.\n\n${pied(d.bailleur)}`,
  };
}

/**
 * Annonce au locataire qu'un document l'attend dans son espace. Le lien personnel n'est pas répété ici : il n'existe en clair qu'au
 * moment où le bailleur l'envoie. Le nom du fichier est nettoyé : il vient de l'extérieur et ne doit pas pouvoir fausser le message.
 */
export function courrielDocumentPartage(d: { bailleur: string; logement: string; nomDocument: string; categorie: string }): Courriel {
  const nom = d.nomDocument.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  return {
    objet: `${d.bailleur} a mis un document à votre disposition`,
    texte: `Bonjour,\n\n${d.bailleur} a mis un document à votre disposition dans votre espace locataire : « ${nom} » (${d.categorie.toLowerCase()}), pour le logement situé ${d.logement}.\n\nPour le consulter, ouvrez votre espace locataire avec votre lien personnel, celui que ${d.bailleur} vous a envoyé. Si vous ne le retrouvez plus, demandez-lui de vous en envoyer un nouveau.\n\n${pied(d.bailleur)}`,
  };
}

/** Invitation à rejoindre un compte. Le lien ne marche qu'avec l'adresse invitée : le message le dit, pour qui l'a reçu par erreur. */
export function courrielInvitation(d: { invitant: string; compte: string; role: string; lien: string }): Courriel {
  const nette = (t: string) => t.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  const invitant = nette(d.invitant), compte = nette(d.compte);
  return {
    objet: `${invitant} vous invite à rejoindre « ${compte} » sur ${NOM_PRODUIT}`,
    texte: `Bonjour,\n\n${invitant} vous invite à rejoindre le compte « ${compte} » sur ${NOM_PRODUIT}, avec le rôle : ${d.role.toLowerCase()}.\n\nPour accepter :\n1. connectez-vous à ${NOM_PRODUIT}, ou créez un compte, avec cette adresse e-mail ;\n2. ouvrez ce lien :\n${d.lien}\n\nLe lien est valable sept jours et ne fonctionne qu'avec cette adresse e-mail. Si vous ne connaissez pas ${invitant}, ignorez ce message : il ne se passera rien.\n\n${pied(invitant)}`,
  };
}

/** Le lien personnel de l'espace du propriétaire (il n'est montré qu'une fois : l'e-mail est le moyen de le lui remettre). */
export function courrielEspaceProprietaire(d: { agence: string; lien: string }): Courriel {
  return {
    objet: `${d.agence} vous ouvre votre espace propriétaire`,
    texte: `Bonjour,\n\n${d.agence} vous ouvre votre espace propriétaire : vous y suivez vos logements, vos loyers et vos comptes rendus de gestion, que vous téléchargez en PDF.\n\nVotre lien personnel :\n${d.lien}\n\nCe lien vous est personnel : ne le transmettez pas.\n\n${pied(d.agence)}`,
  };
}

/** Le compte rendu de gestion remis au propriétaire mandant, en pièce jointe. Le message est court : tout est dans le PDF. */
export function courrielCrg(d: { agence: string; periode: string; numeroMandat: number; espaceActif: boolean }): Courriel {
  return {
    objet: `Votre compte rendu de gestion, ${d.periode}`,
    texte: `Bonjour,\n\nVous trouverez ci-joint le compte rendu de gestion ${dePeriode(d.periode)}, pour votre mandat n° ${d.numeroMandat}.${d.espaceActif ? "\n\nVous le retrouvez aussi dans votre espace propriétaire, avec le lien personnel que nous vous avons transmis." : ""}\n\n${pied(d.agence)}`,
  };
}

/**
 * Un message libre du bailleur à son locataire. Le texte est celui du bailleur, nettoyé : pas de caractère de contrôle, pas de ligne vide en excès.
 * Le pied dit de qui vient le message et que répondre l'adresse au bailleur.
 */
export function courrielMessageLocataire(d: { bailleur: string; objet: string; corps: string }): Courriel {
  const corps = d.corps.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/\n{3,}/g, "\n\n").trim();
  return { objet: d.objet.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 200), texte: `${corps}\n\n${pied(d.bailleur)}` };
}

/** Prévient le bailleur de ce qui est arrivé : une ligne par paiement, avec le reste dû sur le bail. Aucune donnée bancaire. */
export function courrielPaiementsRecus(d: { lignes: { locataire: string; logement: string; montantCents: number; date: string; depot: boolean }[] }): Courriel {
  const n = d.lignes.length;
  const total = d.lignes.reduce((s, l) => s + l.montantCents, 0);
  const detail = d.lignes.map((l) => `- ${l.locataire}, ${l.logement} : ${euros(l.montantCents)} le ${dateLongue(l.date)}${l.depot ? " (dépôt de garantie)" : ""}`).join("\n");
  return {
    objet: n === 1 ? `Paiement reçu : ${euros(d.lignes[0].montantCents)}, ${d.lignes[0].locataire}` : `${n} paiements reçus, ${euros(total)} au total`,
    texte: `Bonjour,\n\n${n === 1 ? "Un paiement vient d'être enregistré" : `${n} paiements viennent d'être enregistrés`} sur votre compte ${NOM_PRODUIT} :\n\n${detail}\n\n`
      + `Si la quittance automatique est activée, elle part au locataire dès que le loyer est soldé.\n\nVous recevez ce message parce que l'alerte de paiement est activée : vous pouvez la désactiver dans Paramètres, rubrique « Alertes ».\n\n--\n${NOM_PRODUIT}`,
  };
}

/** Au bailleur : des loyers sont en retard depuis la dernière nuit. */
export function courrielRetards(d: { lignes: { locataire: string; logement: string; resteCents: number; dateEcheance: string }[] }): Courriel {
  const n = d.lignes.length;
  const detail = d.lignes.map((l) => `- ${l.locataire}, ${l.logement} : ${euros(l.resteCents)} dû depuis le ${dateLongue(l.dateEcheance)}`).join("\n");
  return {
    objet: n === 1 ? `Loyer en retard : ${d.lignes[0].locataire}` : `${n} loyers en retard`,
    texte: `Bonjour,\n\n${n === 1 ? "Un loyer n'est pas encore réglé" : `${n} loyers ne sont pas encore réglés`} :\n\n${detail}\n\n`
      + `Vous pouvez relancer d'un clic depuis la fiche de la location. Si les relances automatiques sont activées, elles partent selon votre réglage.\n\nVous recevez ce message parce que l'alerte de retard est activée : vous pouvez la désactiver dans Paramètres, rubrique « Alertes ».\n\n--\n${NOM_PRODUIT}`,
  };
}

/** Au bailleur : des loyers ont été révisés automatiquement cette nuit. */
export function courrielRevisionsAppliquees(d: { lignes: { locataire: string; logement: string; ancienCents: number; nouveauCents: number }[] }): Courriel {
  const n = d.lignes.length;
  const detail = d.lignes.map((l) => `- ${l.locataire}, ${l.logement} : ${euros(l.ancienCents)} devient ${euros(l.nouveauCents)}`).join("\n");
  return {
    objet: n === 1 ? `Loyer révisé automatiquement : ${d.lignes[0].locataire}` : `${n} loyers révisés automatiquement`,
    texte: `Bonjour,\n\n${n === 1 ? "Un loyer a été révisé" : `${n} loyers ont été révisés`} selon l'indice, comme vous l'avez demandé :\n\n${detail}\n\n`
      + `La lettre de révision part au locataire s'il a une adresse e-mail. Vous pouvez annuler une révision depuis la fiche de la location.\n\n--\n${NOM_PRODUIT}`,
  };
}

/** Au locataire : la lettre de révision du loyer est en pièce jointe. */
export function courrielRevision(d: { bailleur: string; logement: string }): Courriel {
  return { objet: "Révision annuelle de votre loyer", texte: `Bonjour,\n\nVous trouverez ci-joint la lettre de révision annuelle du loyer du logement situé ${d.logement}.\n\n${pied(d.bailleur)}` };
}

/**
 * Au locataire : demande de son attestation d'assurance habitation. Fondement : le locataire d'un bail d'habitation (bail mobilité compris)
 * justifie de son assurance à la remise des clés puis une fois par an, à la demande du propriétaire (Service-Public, fiche vérifiée le 16/04/2025).
 * `finLe` : fin de validité de l'attestation déjà reçue, si on en a une.
 */
export function courrielAssurance(d: { bailleur: string; logement: string; finLe?: string | null }): Courriel {
  const deja = d.finLe ? `La dernière attestation que j'ai reçue est valable jusqu'au ${dateLongue(d.finLe)}. ` : "";
  return {
    objet: "Votre attestation d'assurance habitation",
    texte: `Bonjour,\n\nVous occupez le logement situé ${d.logement}. Le locataire d'un logement loué avec un bail d'habitation doit justifier de son assurance habitation (au minimum les risques locatifs : incendie, explosion, dégât des eaux) à la remise des clés, puis une fois par an, à la demande du propriétaire.\n\n${deja}Pourriez-vous me faire parvenir votre attestation d'assurance en cours de validité ? Il suffit de répondre à ce message en joignant le document.\n\n${pied(d.bailleur)}`,
  };
}

/** Au locataire : la régularisation des charges est en pièce jointe et déposée dans son espace. */
export function courrielRegularisation(d: { bailleur: string; logement: string }): Courriel {
  return { objet: "Régularisation des charges", texte: `Bonjour,\n\nVous trouverez ci-joint le décompte de régularisation des charges du logement situé ${d.logement}, avec le détail du calcul. Il est aussi déposé dans votre espace locataire, où vous pouvez le retrouver à tout moment.\n\n${pied(d.bailleur)}` };
}

/** Au locataire : le décompte de sortie est en pièce jointe. */
export function courrielDecompte(d: { bailleur: string; logement: string }): Courriel {
  return { objet: "Décompte de sortie et dépôt de garantie", texte: `Bonjour,\n\nVous trouverez ci-joint le décompte de sortie du logement situé ${d.logement}, avec le détail du dépôt de garantie.\n\n${pied(d.bailleur)}` };
}

/** Au locataire : la quittance du mois et l'appel de loyer du mois suivant, dans un seul PDF. */
export function courrielQuittanceEtAppel(d: { bailleur: string; logement: string; moisQuittance: string | null; moisAppel: string; aPayer: string; avecAide: boolean }): Courriel {
  // « moisQuittance » est la période lisible : « novembre 2026 » ou, au prorata, « du 29 au 30 novembre 2026 ».
  const q = d.moisQuittance ? `votre quittance ${dePeriode(d.moisQuittance)} et ` : "";
  return {
    objet: d.moisQuittance ? `Votre quittance ${dePeriode(d.moisQuittance)} et l'appel de loyer de ${d.moisAppel}` : `Votre appel de loyer de ${d.moisAppel}`,
    texte: `Bonjour,\n\nVous trouverez ci-joint, dans un seul document, ${q}l'appel de loyer de ${d.moisAppel} pour le logement situé ${d.logement}.\n\nMontant prévisionnel à payer : ${d.aPayer}${d.avecAide ? " (après déduction de l'aide au logement prévisionnelle)" : ""}.\n\n${pied(d.bailleur)}`,
  };
}
