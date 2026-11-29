import { NextResponse } from "next/server";
import { communesDuCodePostal, estCodePostal, suggestionsAdresse } from "@/lib/adresse";
import { supabaseServeur } from "@/lib/supabase/serveur";

// Aide à la saisie : réservée aux personnes connectées (elle ne sert que dans l'espace de gestion).
//   GET /api/adresse?cp=11700            → { communes: ["CAPENDU"] }
//   GET /api/adresse?q=2 rue du col&cp=… → { suggestions: [{ libelle, adresse, code_postal, ville }] }
export async function GET(requete: Request) {
  const { data } = await (await supabaseServeur()).auth.getUser();
  if (!data.user) return NextResponse.json({ erreur: "connexion" }, { status: 401 });
  const url = new URL(requete.url);
  const cp = url.searchParams.get("cp") ?? "";
  const q = url.searchParams.get("q");
  const entetes = { "Cache-Control": "private, max-age=3600" };
  if (q !== null) return NextResponse.json({ suggestions: await suggestionsAdresse(q, estCodePostal(cp) ? cp : null) }, { headers: entetes });
  if (estCodePostal(cp)) return NextResponse.json({ communes: await communesDuCodePostal(cp) }, { headers: entetes });
  return NextResponse.json({ erreur: "requete" }, { status: 400 });
}
