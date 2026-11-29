import Link from "next/link";
import { notFound } from "next/navigation";
import { Carte, Message, Partie } from "@/components/ui";
import { euros } from "@/lib/argent";
import { amortissement, mensualiteCents, restantDuAu, totauxCredit } from "@/lib/credit";
import { aujourdhuiParis, moisAnnee } from "@/lib/dates";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Tableau d'amortissement" };

export default async function TableauAmortissement({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const c = await contexte();
  const supabase = await supabaseServeur();
  const [{ data: lot }, { data: k }] = await Promise.all([
    supabase.from("lots").select("designation").eq("organisation_id", c.organisation.id).eq("id", id).maybeSingle(),
    supabase.from("credits_immobiliers").select("capital_cents, taux_bp, duree_mois, date_debut, assurance_mensuelle_cents, banque").eq("organisation_id", c.organisation.id).eq("lot_id", id).maybeSingle(),
  ]);
  if (!lot || !k) notFound();
  const lignes = amortissement({ capitalCents: k.capital_cents, tauxBp: k.taux_bp, dureeMois: k.duree_mois, dateDebut: k.date_debut, assuranceMensuelleCents: k.assurance_mensuelle_cents });
  const t = totauxCredit(lignes), moisCourant = aujourdhuiParis().slice(0, 7);
  const base = mensualiteCents(k.capital_cents, k.taux_bp, k.duree_mois);
  // Par année : lecture rapide, puis le détail mois par mois.
  const annees = [...new Set(lignes.map((l) => l.mois.slice(0, 4)))].map((a) => {
    const du = lignes.filter((l) => l.mois.startsWith(a));
    return { a, interets: du.reduce((s, l) => s + l.interetsCents, 0), capital: du.reduce((s, l) => s + l.capitalCents, 0), assurance: du.reduce((s, l) => s + l.assuranceCents, 0), restant: du[du.length - 1].restantDuCents };
  });
  return (
    <div className="space-y-8">
      <header className="px-1">
        <Link href="/rentabilite" className="font-semibold underline">← Rentabilité</Link>
        <h1 className="mt-3 text-[32px] sm:text-[44px]">Amortissement du crédit</h1>
        <p className="mt-2 text-lg text-zinc">{lot.designation}{k.banque ? ` · ${k.banque}` : ""} · {euros(k.capital_cents)} à {(k.taux_bp / 100).toFixed(2).replace(".", ",")} % sur {k.duree_mois} mois</p>
      </header>
      <Carte>
        <dl className="chiffres grid gap-x-8 gap-y-2 text-[15px] sm:grid-cols-2">
          <div className="flex justify-between gap-4"><dt className="text-zinc">Mensualité hors assurance</dt><dd>{euros(base)}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-zinc">Assurance par mois</dt><dd>{euros(k.assurance_mensuelle_cents)}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-zinc">Total des intérêts</dt><dd>{euros(t.interetsCents)}</dd></div>
          <div className="flex justify-between gap-4"><dt className="text-zinc">Total de l'assurance</dt><dd>{euros(t.assuranceCents)}</dd></div>
          <div className="flex justify-between gap-4 font-semibold"><dt>Coût total du crédit</dt><dd>{euros(t.interetsCents + t.assuranceCents)}</dd></div>
          <div className="flex justify-between gap-4 font-semibold"><dt>Capital restant dû aujourd'hui</dt><dd>{euros(restantDuAu(lignes, moisCourant, k.capital_cents))}</dd></div>
        </dl>
      </Carte>
      <Partie titre="Année par année">
        <div className="overflow-x-auto rounded-(--radius-carte) border border-filet bg-page">
          <table className="chiffres w-full min-w-[34rem] text-[15px]">
            <thead><tr className="border-b border-filet text-left text-zinc"><th scope="col" className="px-4 py-3 font-medium">Année</th><th scope="col" className="px-3 py-3 text-right font-medium">Capital remboursé</th><th scope="col" className="px-3 py-3 text-right font-medium">Intérêts</th><th scope="col" className="px-3 py-3 text-right font-medium">Assurance</th><th scope="col" className="px-4 py-3 text-right font-medium">Restant dû</th></tr></thead>
            <tbody>{annees.map((x) => (
              <tr key={x.a} className="border-b border-filet last:border-0"><th scope="row" className="px-4 py-2.5 text-left font-normal">{x.a}</th><td className="px-3 py-2.5 text-right">{euros(x.capital)}</td><td className="px-3 py-2.5 text-right">{euros(x.interets)}</td><td className="px-3 py-2.5 text-right">{euros(x.assurance)}</td><td className="px-4 py-2.5 text-right">{euros(x.restant)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </Partie>
      <Partie titre="Mois par mois">
        <div className="max-h-[32rem] overflow-auto rounded-(--radius-carte) border border-filet bg-page">
          <table className="chiffres w-full min-w-[38rem] text-[15px]">
            <thead className="sticky top-0 bg-page"><tr className="border-b border-filet text-left text-zinc"><th scope="col" className="px-4 py-3 font-medium">Mois</th><th scope="col" className="px-3 py-3 text-right font-medium">Mensualité</th><th scope="col" className="px-3 py-3 text-right font-medium">Capital</th><th scope="col" className="px-3 py-3 text-right font-medium">Intérêts</th><th scope="col" className="px-3 py-3 text-right font-medium">Assurance</th><th scope="col" className="px-4 py-3 text-right font-medium">Restant dû</th></tr></thead>
            <tbody>{lignes.map((l) => (
              <tr key={l.rang} className={`border-b border-filet last:border-0 ${l.mois === moisCourant ? "bg-email-pale font-semibold" : ""}`}>
                <th scope="row" className="px-4 py-2 text-left font-normal first-letter:uppercase">{moisAnnee(`${l.mois}-01`)}</th>
                <td className="px-3 py-2 text-right">{euros(l.totalCents)}</td><td className="px-3 py-2 text-right">{euros(l.capitalCents)}</td><td className="px-3 py-2 text-right">{euros(l.interetsCents)}</td><td className="px-3 py-2 text-right">{euros(l.assuranceCents)}</td><td className="px-4 py-2 text-right">{euros(l.restantDuCents)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <div className="mt-4"><Message ton="alerte">Simulation indicative : le tableau remis par votre banque fait foi. La mensualité affichée comprend l'assurance ; le dernier mois solde exactement le capital restant.</Message></div>
      </Partie>
    </div>
  );
}
