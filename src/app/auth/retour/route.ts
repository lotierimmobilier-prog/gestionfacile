import type { NextRequest } from "next/server";
import { supabaseServeur } from "@/lib/supabase/serveur";

// Arrivée depuis un lien reçu par e-mail : confirmation d'inscription ou mot de passe oublié.
// Le lien porte une empreinte à usage unique ; une fois vérifiée, la session est ouverte.
// La destination est choisie ici, jamais lue telle quelle dans l'adresse : pas de redirection vers un autre site.
const SUITES: Record<string, string> = { recovery: "/nouveau-mot-de-passe", signup: "/bienvenue", email: "/bienvenue", invite: "/nouveau-mot-de-passe", email_change: "/parametres" };

export async function GET(requete: NextRequest) {
  const p = requete.nextUrl.searchParams;
  const supabase = await supabaseServeur();
  const type = p.get("type") ?? "";
  let reussi = false, suite = "/tableau-de-bord";
  if (p.get("token_hash") && type in SUITES) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: p.get("token_hash")!, type: type as "recovery" | "signup" | "email" | "invite" | "email_change" });
    reussi = !error; suite = SUITES[type];
  } else if (p.get("code")) {
    const { error } = await supabase.auth.exchangeCodeForSession(p.get("code")!);
    reussi = !error; suite = p.get("suite") === "mot-de-passe" ? "/nouveau-mot-de-passe" : "/bienvenue";
  }
  // Redirection relative : elle reste sur l'adresse que le visiteur a utilisée, quel que soit le serveur placé devant.
  return new Response(null, { status: 303, headers: { location: reussi ? suite : "/connexion?lien=expire" } });
}
