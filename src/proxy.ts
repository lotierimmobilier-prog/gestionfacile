import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIQUES = ["/", "/connexion", "/inscription", "/mot-de-passe-oublie", "/mentions-legales", "/conditions", "/confidentialite", "/rgpd", "/auth/retour", "/api/sante", "/guides", "/blog", "/pour-les-pros", "/robots.txt", "/sitemap.xml", "/llms.txt", "/manifest.webmanifest"];
// Pages et fichiers ouverts à tous : présentation, guides, fichiers lus par les moteurs et les assistants.
const estPublique = (chemin: string) =>
  PUBLIQUES.includes(chemin) || chemin.startsWith("/guides/") || chemin.startsWith("/blog/") || chemin.startsWith("/espace/") || chemin.startsWith("/proprietaire/") || chemin.startsWith("/invitation/") || chemin.startsWith("/api/cron/") || chemin.startsWith("/api/liaison/") || chemin.startsWith("/api/stripe/") || /^\/(opengraph-image|icon)/.test(chemin);

// Rafraîchit la session à chaque requête et ferme les pages de gestion aux
// visiteurs non connectés. Les droits fins restent vérifiés par la base (RLS).
export async function proxy(requete: NextRequest) {
  let reponse = NextResponse.next({ request: requete });
  const supabase = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => requete.cookies.getAll(),
      setAll: (liste) => {
        for (const { name, value } of liste) requete.cookies.set(name, value);
        reponse = NextResponse.next({ request: requete });
        for (const { name, value, options } of liste) reponse.cookies.set(name, value, { ...options, httpOnly: true, sameSite: "lax" });
      },
    },
  });
  const { data } = await supabase.auth.getUser();
  const chemin = requete.nextUrl.pathname;
  if (!data.user && !estPublique(chemin)) {
    return NextResponse.redirect(new URL("/connexion", requete.url));
  }
  if (data.user && (chemin === "/connexion" || chemin === "/inscription")) {
    return NextResponse.redirect(new URL("/tableau-de-bord", requete.url));
  }
  return reponse;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|sw\\.js$|hors-ligne\\.html$|.*\\.(?:svg|png|jpg|webp|woff2)$).*)"] };
