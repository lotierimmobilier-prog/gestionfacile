import { timingSafeEqual } from "node:crypto";
import { passerRelancesAutomatiques } from "@/lib/relances-auto";

// Passage quotidien des relances automatiques. Appelé par le planificateur de l'hébergeur, une fois par jour,
// avec l'en-tête « Authorization: Bearer <CRON_SECRET> ». Sans secret réglé, la route n'existe pas.
export async function POST(requete: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !process.env.SUPABASE_SERVICE_ROLE_KEY) return new Response("Introuvable.", { status: 404 });
  const recu = Buffer.from(requete.headers.get("authorization") ?? ""), attendu = Buffer.from(`Bearer ${secret}`);
  if (recu.length !== attendu.length || !timingSafeEqual(recu, attendu)) return new Response("Non autorisé.", { status: 401 });
  return Response.json(await passerRelancesAutomatiques());
}
