import { CORPS_MAX_OCTETS, empreinteSha256, lireMessage, verifierSignature } from "@/lib/liaison";
import { verifierPdf } from "@/lib/depot-pdf";
import { clientService } from "@/lib/supabase/service";

// Réception des documents envoyés par Signabail (bail signé) et Constatio (état des lieux terminé).
// Le message est signé avec le secret propre à chaque partenaire. Réponses :
//   200 { statut: "recu" | "deja" | "refuse" }  : définitif, l'expéditeur n'insiste pas ;
//   200 { statut: "inconnu" }                    : personne n'attend ce document (liaison non activée) : l'expéditeur réessaiera ;
//   200 { statut: "ignore" }                     : message d'essai ;
//   400 format, 401 signature, 413 trop gros, 503 liaison non réglée.
const json = (statut: number, corps: unknown) => Response.json(corps, { status: statut, headers: { "cache-control": "no-store" } });
const SECRETS = { signabail: "SIGNABAIL_WEBHOOK_SECRET", constatio: "CONSTATIO_WEBHOOK_SECRET" } as const;

export async function POST(requete: Request) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return json(503, { statut: "erreur", motif: "liaison_non_reglee" });
  const declare = Number(requete.headers.get("content-length") ?? 0);
  if (declare > CORPS_MAX_OCTETS) return json(413, { statut: "refuse", motif: "taille" });
  const brut = await requete.text();
  if (brut.length > CORPS_MAX_OCTETS) return json(413, { statut: "refuse", motif: "taille" });

  let donnees: unknown;
  try { donnees = JSON.parse(brut); } catch { return json(400, { statut: "refuse", motif: "format" }); }
  const source = (donnees as { source?: unknown } | null)?.source;
  if (source !== "signabail" && source !== "constatio") return json(400, { statut: "refuse", motif: "source" });
  // Le secret de la source déclarée : un message ne se fait pas passer pour un autre expéditeur.
  const secret = process.env[SECRETS[source]];
  if (!secret) return json(503, { statut: "erreur", motif: "liaison_non_reglee" });
  if (!verifierSignature(secret, requete.headers.get("x-partenaire-signature"), brut)) return json(401, { statut: "refuse", motif: "signature" });

  const lu = lireMessage(donnees);
  if (!lu.ok) return json(400, { statut: "refuse", motif: lu.motif });
  const m = lu.message;
  if (m.test) return json(200, { statut: "ignore" });

  const octets = new Uint8Array(Buffer.from(m.document.pdf_base64, "base64"));
  const empreinte = empreinteSha256(octets);
  if (m.document.sha256 && m.document.sha256 !== empreinte) return json(400, { statut: "refuse", motif: "empreinte" });
  // Mêmes règles que le dépôt à la main : PDF léger, sans contenu actif. Le refus est tout de même journalisé pour le titulaire.
  const verdict = verifierPdf(octets, m.document.nom);
  const { data, error } = await clientService().rpc("recevoir_document_liaison", {
    p_message_id: m.id, p_source: m.source, p_type: m.type, p_email: m.compte.email, p_compte: m.compte.id, p_nom: verdict.ok ? verdict.nom : m.document.nom,
    p_adresse: m.logement.adresse, p_cp: m.logement.code_postal, p_locataires: m.locataires, p_base64: verdict.ok ? m.document.pdf_base64 : "", p_empreinte: empreinte,
    p_refus: verdict.ok ? null : verdict.erreur,
  });
  if (error) { console.error("liaison", error.code); return json(500, { statut: "erreur" }); }
  // Version 2 : le bail signé apporte aussi le logement, les locataires et les conditions. Une reprise qui échoue ne perd pas le document, déjà rangé.
  const resultat = data as { statut?: string; document_id?: string } | null;
  if (m.reprise && resultat?.statut === "recu" && resultat.document_id) {
    const reprise = await clientService().rpc("reprendre_bail_signe", { p_document: resultat.document_id, p_reprise: m.reprise });
    if (reprise.error) console.error("liaison reprise", reprise.error.code);
    else return json(200, { ...resultat, reprise: (reprise.data as { reprise?: string } | null)?.reprise ?? "aucune" });
  }
  return json(200, data);
}
