import { lireDemandeLiaison, verifierSignature } from "@/lib/liaison";
import { clientService } from "@/lib/supabase/service";

// Liaison d'un compte Signabail ou Constatio à un compte Quittancio. Le titulaire a demandé un code dans Quittancio et l'a saisi chez la source ; la source nous
// le présente ici, dans un message signé avec son secret, avec l'identifiant de son compte. Réponses :
//   200 { statut: "ok" }         : le compte est relié (la source garde l'état « relié ») ;
//   200 { statut: "refuse" }     : code inconnu, expiré ou déjà utilisé (on ne dit pas lequel) ;
//   200 { statut: "conflit" }    : ce compte de la source est déjà relié à un autre compte Quittancio ;
//   400 format, 401 signature, 429 trop d'essais, 503 liaison non réglée.
const json = (statut: number, corps: unknown) => Response.json(corps, { status: statut, headers: { "cache-control": "no-store" } });
const SECRETS = { signabail: "SIGNABAIL_WEBHOOK_SECRET", constatio: "CONSTATIO_WEBHOOK_SECRET" } as const;

// Frein aux essais de codes : 8 refus par compte de la source et par 10 minutes (en mémoire : suffisant avec un code de 15 minutes et un message signé).
const essais = new Map<string, { n: number; debut: number }>();
const FENETRE_MS = 10 * 60_000, MAX = 8;
function tropEssais(cle: string, maintenant = Date.now()): boolean {
  const e = essais.get(cle);
  if (!e || maintenant - e.debut > FENETRE_MS) return false;
  return e.n >= MAX;
}
function noterRefus(cle: string, maintenant = Date.now()) {
  const e = essais.get(cle);
  if (!e || maintenant - e.debut > FENETRE_MS) essais.set(cle, { n: 1, debut: maintenant }); else e.n += 1;
  if (essais.size > 5000) for (const [k, v] of essais) if (maintenant - v.debut > FENETRE_MS) essais.delete(k);
}

export async function POST(requete: Request) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return json(503, { statut: "erreur", motif: "liaison_non_reglee" });
  const brut = await requete.text();
  if (brut.length > 20_000) return json(400, { statut: "refuse", motif: "taille" });
  let donnees: unknown;
  try { donnees = JSON.parse(brut); } catch { return json(400, { statut: "refuse", motif: "format" }); }
  const source = (donnees as { source?: unknown } | null)?.source;
  if (source !== "signabail" && source !== "constatio") return json(400, { statut: "refuse", motif: "source" });
  const secret = process.env[SECRETS[source]];
  if (!secret) return json(503, { statut: "erreur", motif: "liaison_non_reglee" });
  if (!verifierSignature(secret, requete.headers.get("x-partenaire-signature"), brut)) return json(401, { statut: "refuse", motif: "signature" });
  const lu = lireDemandeLiaison(donnees);
  if (!lu.ok) return json(400, { statut: "refuse", motif: lu.motif });
  const d = lu.demande, cle = `${d.source}:${d.compte.id}`;
  if (tropEssais(cle)) return json(429, { statut: "refuse", motif: "trop_d_essais" });
  const { data, error } = await clientService().rpc("relier_compte_liaison", { p_source: d.source, p_code: d.code, p_compte: d.compte.id });
  if (error) { console.error("liaison relier", error.code); return json(500, { statut: "erreur" }); }
  const statut = (data as { statut?: string } | null)?.statut ?? "refuse";
  if (statut !== "ok") noterRefus(cle);
  return json(200, { statut, ...(statut === "ok" ? { compte: (data as { compte?: string }).compte } : {}) });
}
