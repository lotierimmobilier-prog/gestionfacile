import { aujourdhuiParis } from "@/lib/dates";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

// Export des données du compte (droit à la portabilité) : un fichier JSON, table par table.
// Les règles d'accès de la base s'appliquent : seules les données du compte de l'utilisateur sortent.
// Les IBAN restent chiffrés et le logo n'est pas repris : l'export ne contient aucun secret en clair.
const TABLES = ["lots", "locataires", "baux", "bail_parties", "echeances", "paiements", "depenses", "relances", "relances_recommandes", "departs",
  "proprietaires", "mandats", "crg", "contrats_gli", "adhesions_gli", "cotisations_gli", "modeles_documents", "envois_emails", "releves_bancaires", "releves_lignes", "documents", "ecritures", "ecriture_lignes"];

const SANS_COLONNE = ["bail_parties"];

export async function GET() {
  const c = await contexte();
  if (c.role !== "proprietaire") return new Response("Seul le titulaire du compte peut exporter ses données.", { status: 403 });
  const supabase = await supabaseServeur();
  const donnees: Record<string, unknown> = { produit_le: new Date().toISOString(), compte: c.organisation };
  for (const table of TABLES) {
    const q = supabase.from(table).select("*");
    // Sans colonne de compte, la table est filtrée par les règles d'accès seules.
    const { data, error } = await (SANS_COLONNE.includes(table) ? q : q.eq("organisation_id", c.organisation.id));
    donnees[table] = error ? [] : data;
  }
  return new Response(JSON.stringify(donnees, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="mes-donnees-${aujourdhuiParis()}.json"`, "cache-control": "private, no-store" },
  });
}
