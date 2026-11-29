import type { NextRequest } from "next/server";
import { synchroniserConnexion, type Connexion } from "@/lib/banque-synchro";
import { adresseIpVisiteur, entetesPsu } from "@/lib/open-banking";
import { creerSession, listerBanques, synchroDisponible } from "@/lib/open-banking-api";
import { supabaseServeur } from "@/lib/supabase/serveur";
import { clientService } from "@/lib/supabase/service";

// Retour de la banque après le consentement. Le jeton (« state ») relie cette réponse à la demande du bailleur connecté :
// il ne sert qu'une fois, dans la demi-heure. Redirection relative, pour rester sur l'adresse utilisée par le visiteur.
const vers = (adresse: string) => new Response(null, { status: 303, headers: { location: adresse } });

export async function GET(requete: NextRequest) {
  const p = requete.nextUrl.searchParams;
  const etat = p.get("state") ?? "", code = p.get("code") ?? "";
  if (!synchroDisponible()) return vers("/rapprochement");
  if (p.get("error") || !etat || !code) return vers("/rapprochement?banque=refusee#synchro");
  try {
    const comptes = await creerSession(code);
    const supabase = await supabaseServeur();
    const { data: id, error } = await supabase.rpc("finaliser_connexion_bancaire", { p_jeton: etat, p_comptes: comptes });
    if (error) return vers("/rapprochement?banque=lien#synchro");
    // Première lecture : les 90 derniers jours.
    const service = clientService();
    const { data: c } = await service.from("connexions_bancaires").select("id, organisation_id, banque, comptes, derniere_synchro").eq("id", id).single();
    if (c) {
      // Le bailleur est présent : la première lecture transmet ses en-têtes (pas de limite de lectures en arrière-plan).
      const banque = (await listerBanques("FR").catch(() => [])).find((b) => b.nom === c.banque);
      const h = requete.headers;
      const psu = entetesPsu(banque?.psuRequis ?? [], { ip: adresseIpVisiteur(h), userAgent: h.get("user-agent") ?? undefined, accept: h.get("accept") ?? undefined, acceptEncoding: h.get("accept-encoding") ?? undefined, acceptLanguage: h.get("accept-language") ?? undefined });
      await synchroniserConnexion(service, c as Connexion, { psu });
    }
    return vers("/rapprochement?banque=ok#a-traiter");
  } catch (e) {
    console.error("retour bancaire", (e as Error).message);
    return vers("/rapprochement?banque=erreur#synchro");
  }
}
