import { timingSafeEqual } from "node:crypto";
import { synchroniserToutes } from "@/lib/banque-synchro";
import { synchroDisponible } from "@/lib/open-banking-api";
import { clientService } from "@/lib/supabase/service";

// Passage quotidien de la synchronisation bancaire, avec « Authorization: Bearer <CRON_SECRET> ».
// Sans secret, sans clé de service ou sans identifiants de l'agrégateur, la route n'existe pas.
export async function POST(requete: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !process.env.SUPABASE_SERVICE_ROLE_KEY || !synchroDisponible()) return new Response("Introuvable.", { status: 404 });
  const recu = Buffer.from(requete.headers.get("authorization") ?? ""), attendu = Buffer.from(`Bearer ${secret}`);
  if (recu.length !== attendu.length || !timingSafeEqual(recu, attendu)) return new Response("Non autorisé.", { status: 401 });
  return Response.json(await synchroniserToutes(clientService()));
}
