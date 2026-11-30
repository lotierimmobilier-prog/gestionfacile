// Liaison avec Signabail et Constatio : messages signés qui apportent un bail signé ou un état des lieux dans les documents.
// Même format de signature que celui qu'utilisent déjà Signabail et Constatio entre eux (X-Partenaire-Signature),
// pour que le secret et le code d'envoi soient les mêmes des trois côtés. Pur : aucun accès réseau ni base.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const TOLERANCE_SECONDES = 300;
export const CORPS_MAX_OCTETS = 4_500_000;       // un PDF de 2 Mo en base64 (2,8 Mo) et ses métadonnées

export type Source = "signabail" | "constatio";
export type TypeMessage = "bail.signe" | "edl.termine";

/** En-tête X-Partenaire-Signature : « t=<secondes>,v1=<HMAC-SHA256 hex de "t.corps"> ». */
export function signerMessage(secret: string, corps: string, maintenant = Date.now()): string {
  const t = Math.floor(maintenant / 1000);
  return `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${corps}`).digest("hex")}`;
}

/** Vrai si la signature est celle du corps, avec ce secret, et assez récente (contre le rejeu d'un message intercepté). */
export function verifierSignature(secret: string, entete: string | null, corps: string, maintenant = Date.now()): boolean {
  if (!secret || !entete) return false;
  const t = /(?:^|,)t=(\d{1,12})(?:,|$)/.exec(entete)?.[1], v1 = /(?:^|,)v1=([0-9a-f]{64})(?:,|$)/.exec(entete)?.[1];
  if (!t || !v1) return false;
  if (Math.abs(maintenant / 1000 - Number(t)) > TOLERANCE_SECONDES) return false;
  const attendu = createHmac("sha256", secret).update(`${t}.${corps}`).digest();
  const recu = Buffer.from(v1, "hex");
  return recu.length === attendu.length && timingSafeEqual(recu, attendu);
}

/** Version 2 (facultative) : tout ce que Signabail sait du bail signé, pour que Quittancio crée la location sans ressaisie. */
export type Reprise = {
  logement: { adresse?: string; code_postal?: string; ville?: string; designation?: string; type?: string; surface_m2?: number; nb_pieces?: number; reference_fiscale?: string; dpe_classe?: string };
  locataires: { civilite?: string; prenom?: string; nom: string; email?: string; telephone?: string }[];
  bail: { type?: string; date_debut?: string; date_fin?: string; loyer_cents?: number; charges_cents?: number; mode_charges?: string; depot_garantie_cents?: number; jour_echeance?: number; terme?: string };
};

export type MessageLiaison = {
  id: string; source: Source; type: TypeMessage; test: boolean;
  compte: { id: string | null; email: string };
  logement: { adresse: string; code_postal: string | null };
  locataires: { nom: string }[];
  document: { nom: string; pdf_base64: string; sha256: string | null };
  reprise: Reprise | null;
};

const texte = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

const entier = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 100_000_000 ? v : undefined);
const date = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

/** Le bloc « reprise » : chaque valeur est contrôlée en forme et en longueur ; ce qui n'est pas lisible est simplement ignoré. */
function lireReprise(v: unknown): Reprise | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>, lg = (r.logement ?? {}) as Record<string, unknown>, bl = (r.bail ?? {}) as Record<string, unknown>;
  const decimal = (x: unknown) => (typeof x === "number" && x > 0 && x < 100000 ? x : undefined);
  const locataires = (Array.isArray(r.locataires) ? r.locataires : []).slice(0, 10).map((l) => {
    const o = (l ?? {}) as Record<string, unknown>;
    return { civilite: texte(o.civilite, 20) || undefined, prenom: texte(o.prenom, 120), nom: texte(o.nom, 120), email: texte(o.email, 254) || undefined, telephone: texte(o.telephone, 30) || undefined };
  }).filter((l) => l.nom);
  return {
    logement: { adresse: texte(lg.adresse, 200) || undefined, code_postal: texte(lg.code_postal, 10) || undefined, ville: texte(lg.ville, 100) || undefined, designation: texte(lg.designation, 120) || undefined,
      type: texte(lg.type, 30) || undefined, surface_m2: decimal(lg.surface_m2), nb_pieces: entier(lg.nb_pieces), reference_fiscale: texte(lg.reference_fiscale, 40) || undefined, dpe_classe: texte(lg.dpe_classe, 1).toUpperCase() || undefined },
    locataires,
    bail: { type: texte(bl.type, 30) || undefined, date_debut: date(bl.date_debut), date_fin: date(bl.date_fin), loyer_cents: entier(bl.loyer_cents), charges_cents: entier(bl.charges_cents),
      mode_charges: texte(bl.mode_charges, 12) || undefined, depot_garantie_cents: entier(bl.depot_garantie_cents), jour_echeance: entier(bl.jour_echeance), terme: texte(bl.terme, 10) || undefined },
  };
}

/** Lit et valide un message. Rien de ce qui arrive de l'extérieur n'est repris sans contrôle de forme et de longueur. */
export function lireMessage(json: unknown): { ok: true; message: MessageLiaison } | { ok: false; motif: string } {
  const m = (json ?? {}) as Record<string, unknown>;
  if (m.source !== "signabail" && m.source !== "constatio") return { ok: false, motif: "source" };
  if (m.type !== "bail.signe" && m.type !== "edl.termine") return { ok: false, motif: "type" };
  if (m.source === "signabail" && m.type !== "bail.signe") return { ok: false, motif: "type" };
  if (m.source === "constatio" && m.type !== "edl.termine") return { ok: false, motif: "type" };
  const id = texte(m.id, 200);
  if (!id) return { ok: false, motif: "id" };
  const compte = (m.compte ?? {}) as Record<string, unknown>, email = texte(compte.email, 254).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, motif: "email" };
  const doc = (m.document ?? {}) as Record<string, unknown>, base64 = typeof doc.pdf_base64 === "string" ? doc.pdf_base64 : "";
  if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return { ok: false, motif: "document" };
  const log = (m.logement ?? {}) as Record<string, unknown>;
  const locataires = (Array.isArray(m.locataires) ? m.locataires : []).slice(0, 10).map((l) => ({ nom: texte((l as Record<string, unknown>)?.nom, 120) })).filter((l) => l.nom);
  const sha = texte(doc.sha256, 64).toLowerCase();
  return {
    ok: true,
    message: {
      id, source: m.source, type: m.type, test: m.test === true,
      compte: { id: texte(compte.id, 200) || null, email },
      logement: { adresse: texte(log.adresse, 200), code_postal: texte(log.code_postal, 10) || null },
      locataires, document: { nom: texte(doc.nom, 200) || "Document", pdf_base64: base64, sha256: /^[0-9a-f]{64}$/.test(sha) ? sha : null },
      reprise: m.source === "signabail" && m.type === "bail.signe" ? lireReprise(m.reprise) : null,
    },
  };
}

export const empreinteSha256 = (octets: Uint8Array) => createHash("sha256").update(octets).digest("hex");

/** Les mots du message à l'utilisateur, pour le journal des documents reçus. */
export const LIBELLE_SOURCE: Record<Source, string> = { signabail: "Signabail", constatio: "Constatio" };
export const LIBELLE_TYPE: Record<TypeMessage, string> = { "bail.signe": "Bail signé", "edl.termine": "État des lieux" };

export type DemandeLiaison = { id: string; source: Source; code: string; compte: { id: string; email: string } };

/** Lit la demande de liaison d'une source : le code saisi par le titulaire et l'identifiant de son compte chez la source. */
export function lireDemandeLiaison(json: unknown): { ok: true; demande: DemandeLiaison } | { ok: false; motif: string } {
  const m = (json ?? {}) as Record<string, unknown>;
  if (m.source !== "signabail" && m.source !== "constatio") return { ok: false, motif: "source" };
  if (m.type !== "liaison.demande") return { ok: false, motif: "type" };
  const id = texte(m.id, 200);
  if (!id) return { ok: false, motif: "id" };
  const code = texte(m.code, 40).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== 10) return { ok: false, motif: "code" };
  const compte = (m.compte ?? {}) as Record<string, unknown>, cid = texte(compte.id, 200), email = texte(compte.email, 254).toLowerCase();
  if (!cid) return { ok: false, motif: "compte" };
  return { ok: true, demande: { id, source: m.source, code, compte: { id: cid, email } } };
}
