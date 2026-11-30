import { timingSafeEqual } from "node:crypto";
import { synchroniserToutes } from "@/lib/banque-synchro";
import { passerRappelsAssurance } from "@/lib/assurance-auto";
import { annoncerRetards, rapprocherAutomatiquement, reviserAutomatiquement } from "@/lib/automatisations";
import { envoyerGroupes } from "@/lib/envoi-groupe";
import { annoncerDocumentsPartages, annoncerPaiements, envoyerAutomatiques } from "@/lib/envois-auto";
import { synchroDisponible } from "@/lib/open-banking-api";
import { passerRelancesAutomatiques } from "@/lib/relances-auto";
import { clientService } from "@/lib/supabase/service";

// LE passage quotidien : un seul appel par jour fait tout. Dans l'ordre : lecture des banques (les virements reçus),
// puis envoi des quittances de ce qui vient d'être soldé, des avis d'échéance à venir, des relances, et l'annonce des documents partagés.
// Chaque étape est indépendante : si l'une échoue, les autres tournent quand même.
// Appel : « Authorization: Bearer <CRON_SECRET> ». Sans secret ni clé de service, la route n'existe pas.
export async function POST(requete: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !process.env.SUPABASE_SERVICE_ROLE_KEY) return new Response("Introuvable.", { status: 404 });
  const recu = Buffer.from(requete.headers.get("authorization") ?? ""), attendu = Buffer.from(`Bearer ${secret}`);
  if (recu.length !== attendu.length || !timingSafeEqual(recu, attendu)) return new Response("Non autorisé.", { status: 401 });

  const service = clientService();
  const etape = async <T,>(nom: string, f: () => Promise<T>): Promise<T | { erreur: string }> => {
    try { return await f(); } catch (e) { console.error(`passage quotidien, ${nom}`, (e as Error).message); return { erreur: nom }; }
  };
  const banque = synchroDisponible() ? await etape("banque", () => synchroniserToutes(service)) : null;
  const rapprochement = await etape("rapprochement", () => rapprocherAutomatiquement(service));
  const revisions = await etape("revisions", () => reviserAutomatiquement(service));
  const groupes = await etape("groupes", () => envoyerGroupes(service));
  const envois = await etape("envois", () => envoyerAutomatiques(service));
  const relances = await etape("relances", () => passerRelancesAutomatiques());
  const assurances = await etape("assurances", () => passerRappelsAssurance(service));
  const documents = await etape("documents", () => annoncerDocumentsPartages(service));
  const paiements = await etape("paiements", () => annoncerPaiements(service));
  const retards = await etape("retards", () => annoncerRetards(service));
  return Response.json({ banque, rapprochement, revisions, groupes, envois, relances, assurances, documents, paiements, retards });
}
