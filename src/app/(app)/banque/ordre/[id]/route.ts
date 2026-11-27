import { dechiffrer } from "@/lib/chiffrement";
import { prelevementsXml, virementsXml } from "@/lib/sepa";
import { supabaseServeur } from "@/lib/supabase/serveur";

type Donnees = {
  ordre: { numero: number; type: "prelevement" | "virement"; date_execution: string; statut: string };
  compte: { titulaire: string; iban_chiffre: string; ics: string | null } | null;
  lignes: { id: string; montant_cents: number; libelle: string; nom: string; iban_chiffre: string | null; rum: string | null; date_signature: string | null }[];
};

// Fichier XML d'un ordre SEPA, à déposer à la banque. Les IBAN sont déchiffrés ici, au dernier moment,
// et le fichier n'est gardé nulle part. La base ne rend les données qu'à l'équipe de gestion du compte.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await supabaseServeur();
  const { data, error } = await supabase.rpc("donnees_ordre", { p_ordre: id });
  const d = data as Donnees | null;
  if (error || !d || !d.compte || d.ordre.statut === "annule") return new Response("Fichier introuvable.", { status: 404 });
  const reference = `${d.ordre.type === "prelevement" ? "PRLV" : "VIR"}-${d.ordre.numero}-${d.ordre.date_execution}`;
  const creeLe = new Date().toISOString().slice(0, 19);
  try {
    const lignes = d.lignes.map((l) => ({
      nom: l.nom, iban: l.iban_chiffre ? dechiffrer(l.iban_chiffre) : "", montantCents: l.montant_cents, motif: l.libelle,
      reference: `${reference}-${l.id.slice(0, 8)}`, rum: l.rum ?? "", dateSignature: l.date_signature ?? "",
    }));
    const iban = dechiffrer(d.compte.iban_chiffre);
    const xml = d.ordre.type === "prelevement"
      ? prelevementsXml({ creancier: { nom: d.compte.titulaire, ics: d.compte.ics ?? "", iban }, dateExecution: d.ordre.date_execution, reference, creeLe, lignes })
      : virementsXml({ donneur: { nom: d.compte.titulaire, iban }, dateExecution: d.ordre.date_execution, reference, creeLe, lignes });
    return new Response(xml, { headers: {
      "content-type": "application/xml; charset=utf-8", "content-disposition": `attachment; filename="${reference}.xml"`, "cache-control": "private, no-store" } });
  } catch (e) {
    return new Response(`Le fichier n'a pas pu être produit : ${e instanceof Error ? e.message : "erreur inconnue"}`, { status: 422 });
  }
}
