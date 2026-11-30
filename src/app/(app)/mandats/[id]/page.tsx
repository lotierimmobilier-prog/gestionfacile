import Link from "next/link";
import { notFound } from "next/navigation";
import { FicheMandat, nomProprietaire, type LotCourt, type Mandat } from "@/components/mandats/fiche-mandat";
import { estEnCours } from "@/lib/bail-en-cours";
import { aujourdhuiParis } from "@/lib/dates";
import { peutGerer } from "@/lib/droits";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Fiche du mandat" };

export default async function FicheDuMandat({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await contexte();
  if (c.plan.edition !== "pro" || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await supabaseServeur();
  const { data: m } = await supabase.from("mandats").select("id, numero, date_debut, taux_honoraires, base_honoraires, depot_garantie_detenteur, proprietaires(id, civilite, prenom, nom, email, iban_fin)")
    .eq("organisation_id", c.organisation.id).eq("id", id).maybeSingle();
  if (!m) notFound();
  const x = m as unknown as Mandat;
  const [{ data: l }, { data: b }, { data: avecAcces }] = await Promise.all([
    supabase.from("lots").select("id, designation, mandat_id, est_demo").eq("organisation_id", c.organisation.id).order("created_at"),
    supabase.from("baux").select("lot_id, statut, date_fin").eq("organisation_id", c.organisation.id),
    supabase.rpc("proprietaires_avec_acces", { p_org: c.organisation.id }),
  ]);
  const lots = ((l ?? []) as LotCourt[]).filter((z) => !z.est_demo);
  // Un logement « loué » = une location EN COURS (bail actif, sortie non passée) : un bail terminé ne bloque plus son rattachement.
  const loues = new Set((b ?? []).filter((z) => estEnCours(z as { statut: string; date_fin: string | null }, aujourdhuiParis())).map((z) => z.lot_id as string));
  const libres = lots.filter((z) => !z.mandat_id && !loues.has(z.id));
  const siens = lots.filter((z) => z.mandat_id === x.id);
  return (
    <div className="space-y-6">
      <header className="px-1">
        <Link href="/mandats" className="font-semibold underline">← Tous les mandats</Link>
        <h1 className="mt-3 text-[32px] sm:text-[44px]">{nomProprietaire(x.proprietaires)}</h1>
        <p className="mt-2 text-lg text-zinc">Mandat n° {x.numero} · <Link href={`/proprietaires/${x.proprietaires.id}`} className="font-semibold text-email underline-offset-4 hover:underline">Fiche du propriétaire</Link></p>
      </header>
      <FicheMandat x={x} siens={siens} libres={libres} gerer={peutGerer(c.role)} accesActif={((avecAcces ?? []) as string[]).includes(x.proprietaires.id)} />
    </div>
  );
}
