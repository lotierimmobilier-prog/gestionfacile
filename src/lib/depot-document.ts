import "server-only";
import { CATEGORIES, verifierPdf } from "./depot-pdf";
import { lireErreur } from "./erreurs";
import { photoEnPdf } from "./photo-pdf";
import { contexte } from "./session";
import { supabaseServeur } from "./supabase/serveur";

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "").trim();

export type Depot = { ok: true; id: string; nom: string } | { ok: false; erreur: string };

/**
 * Le dépôt d'un PDF ou d'une photo, commun à l'espace de documents et aux interventions. Le fichier est contrôlé ici (type, taille,
 * contenu actif) puis encore par la base (espace de l'offre). Une photo devient un PDF d'une page avant tout contrôle.
 */
export async function deposerDocument(f: FormData, rattachement: { bail?: string | null; lot?: string | null }, categorieImposee?: string): Promise<Depot> {
  const fichier = f.get("fichier");
  if (!(fichier instanceof File) || fichier.size === 0) return { ok: false, erreur: "Choisissez le fichier à déposer : un PDF ou une photo." };
  const categorie = categorieImposee ?? texte(f, "categorie");
  if (!CATEGORIES.some((c) => c.code === categorie)) return { ok: false, erreur: "Choisissez le type de document." };
  let octets: Uint8Array = new Uint8Array(await fichier.arrayBuffer());
  let nomBrut = fichier.name;
  if (fichier.type.startsWith("image/")) {
    const photo = await photoEnPdf(octets, fichier.type, fichier.name);
    if (!photo.ok) return { ok: false, erreur: photo.erreur };
    octets = photo.octets; nomBrut = photo.nom;
  }
  const verdict = verifierPdf(octets, nomBrut);
  if (!verdict.ok) return { ok: false, erreur: verdict.erreur };
  const { organisation } = await contexte();
  const supabase = await supabaseServeur();
  const { data, error } = await supabase.rpc("ajouter_document", {
    p_org: organisation.id, p_nom: verdict.nom, p_categorie: categorie, p_bail: rattachement.bail ?? null, p_lot: rattachement.lot ?? null,
    p_base64: Buffer.from(octets).toString("base64"), p_empreinte: verdict.empreinte, p_partage: f.get("partage") === "on",
  });
  if (error) return { ok: false, erreur: lireErreur(error).message };
  return { ok: true, id: String(data), nom: verdict.nom };
}
