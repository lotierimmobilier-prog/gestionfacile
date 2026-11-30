import { Formulaire } from "@/components/formulaires";
import { adresseDe } from "@/components/logements";
import { Bouton, Carte, Champ, Etat, Message, Partie, classeSaisie } from "@/components/ui";
import { lancerAppels } from "@/lib/actions-appels";
import { aideRetenue } from "@/lib/aide-logement";
import { decalerMois, moisParDefaut, moisValide } from "@/lib/appels-de-loyer";
import { montantsAppel } from "@/lib/appel-loyer";
import { lirePartsAide } from "@/lib/part-aide";
import { euros } from "@/lib/argent";
import { aujourdhuiParis, dateLongue, moisAnnee } from "@/lib/dates";
import { peutGerer } from "@/lib/droits";
import { getSoldesLocations } from "@/lib/solde-location";
import { contexte } from "@/lib/session";
import { supabaseServeur } from "@/lib/supabase/serveur";

export const metadata = { title: "Appels de loyer" };

type Ligne = {
  id: string; type: string; aide_organisme: "caf" | "msa" | null; aide_cents: number;
  lots: { designation: string; adresse: string | null; code_postal: string | null; ville: string | null };
  bail_parties: { locataires: { prenom: string; nom: string; email: string | null } }[];
};

export default async function AppelsDeLoyer({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const c = await contexte();
  const { mois: demande } = await searchParams;
  const aujourdhui = `${aujourdhuiParis().slice(0, 7)}-01`;
  const mois = moisValide(demande) ?? moisParDefaut();
  const choix = [decalerMois(aujourdhui, 0), decalerMois(aujourdhui, 1), decalerMois(aujourdhui, 2)];
  if (!choix.includes(mois)) choix.push(mois);
  const gerer = peutGerer(c.role);
  const supabase = await supabaseServeur();
  const [{ data: b }, { data: e }] = await Promise.all([
    supabase.from("baux").select("id, type, aide_organisme, aide_cents, lots(designation, adresse, code_postal, ville), bail_parties(locataires(prenom, nom, email))")
      .eq("organisation_id", c.organisation.id).eq("statut", "actif").eq("est_demo", false).order("created_at"),
    supabase.from("echeances_etat").select("id, bail_id, loyer_cents, charges_cents, date_echeance, paye_cents, statut, reste_cents, en_retard").eq("organisation_id", c.organisation.id).eq("nature", "loyer").eq("periode_debut", mois),
  ]);
  const baux = (b ?? []) as unknown as Ligne[];
  const echeances = new Map((e ?? []).map((x) => [x.bail_id as string, x as { id: string; loyer_cents: number; charges_cents: number; date_echeance: string; paye_cents: number; statut: string; reste_cents: number; en_retard: boolean }]));
  const { data: envois } = await supabase.from("envois_emails").select("bail_id, reference_id, created_at").eq("organisation_id", c.organisation.id).eq("nature", "groupe").eq("statut", "envoye");
  const envoyeLe = new Map<string, string>();
  for (const x of envois ?? []) { const ech = echeances.get(x.bail_id as string); if (ech && ech.id === x.reference_id) envoyeLe.set(x.bail_id as string, x.created_at as string); }

  // Ce qui est déjà réglé pour le mois appelé (paiement d'avance, trop-perçu imputé), dont la part de l'aide déjà versée.
  const aidesRecues = await lirePartsAide(supabase, baux.map((x) => x.id));
  // Le reste dû sur les échéances précédentes : le « en retard (échu) » du solde de la location, sans le mois appelé lui-même.
  const soldes = await getSoldesLocations(supabase, c.organisation.id);
  const lignes = baux.map((x) => {
    const ech = echeances.get(x.id);
    const adresses = x.bail_parties.map((p) => p.locataires.email?.trim()).filter(Boolean);
    const m = ech ? montantsAppel({ loyerCents: ech.loyer_cents, chargesCents: ech.charges_cents, aideCents: aideRetenue(x.type, x.aide_organisme, x.aide_cents)?.cents ?? 0, dejaRegleCents: ech.paye_cents, dejaAideCents: aidesRecues.get(ech.id)?.aideCents ?? 0 }) : null;
    const total = m?.total ?? 0, aide = m?.aideCents ?? 0, deja = m?.dejaRegleCents ?? 0, aPayer = m?.aPayerCents ?? 0;
    const arrieres = Math.max(0, (soldes.get(x.id)?.enRetardCents ?? 0) - (ech?.en_retard ? ech.reste_cents : 0));
    // Un mois déjà réglé reste à appeler tant qu'un reste dû précède : l'appel le porte.
    const regle = Boolean(ech && ech.statut === "paye") && arrieres === 0;
    return { x, ech, adresses, total, aide, deja, aPayer, arrieres, regle, envoye: envoyeLe.get(x.id) ?? null,
      noms: x.bail_parties.map((p) => [p.locataires.prenom, p.locataires.nom].filter(Boolean).join(" ")).join(" et ") || "Locataire" };
  });
  const aEnvoyer = lignes.filter((l) => l.ech && l.adresses.length > 0 && !l.envoye && !l.regle);

  return (
    <div className="space-y-10">
      <header className="px-1">
        <h1 className="text-[32px] sm:text-[44px]">Appels de loyer</h1>
        <p className="mt-2 max-w-2xl text-lg text-zinc">Lancez l'envoi des appels de loyer : chaque locataire reçoit un PDF avec la quittance du mois écoulé (s'il a payé) et l'appel de loyer du mois choisi, aide au logement prévisionnelle comprise. Sinon, ils partent tout seuls le 25, si vous l'avez activé dans les Paramètres.</p>
      </header>

      <Partie titre="Mois à appeler">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <Champ libelle="Loyer du mois de">
            <select name="mois" defaultValue={mois} className={classeSaisie}>{choix.map((m) => <option key={m} value={m} className="first-letter:uppercase">{moisAnnee(m)}</option>)}</select>
          </Champ>
          <Bouton ton="contour">Afficher</Bouton>
        </form>
      </Partie>

      <Partie titre={`Locations, ${moisAnnee(mois)}`}>
        {lignes.length === 0 ? <Carte><p className="text-zinc">Aucune location en cours : les appels de loyer apparaîtront ici dès votre première location.</p></Carte> : (
          <Formulaire action={lancerAppels} envoyer={aEnvoyer.length ? `Lancer les appels de loyer (${aEnvoyer.length})` : "Lancer les appels cochés"} className="space-y-4">
            <input type="hidden" name="mois" value={mois} />
            <ul className="divide-y divide-filet rounded-(--radius-carte) border border-filet bg-page">
              {lignes.map((l) => {
                const peut = gerer && l.ech && l.adresses.length > 0;
                return (
                  <li key={l.x.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5">
                    <input type="checkbox" name="bail" value={l.x.id} defaultChecked={Boolean(peut && !l.envoye && !l.regle)} disabled={!peut} aria-label={`Envoyer l'appel de loyer de ${l.noms}`} className="h-5 w-5 accent-email" />
                    <div className="min-w-0 flex-1 basis-64">
                      <h3 className="font-semibold">{l.noms}</h3>
                      <p className="text-sm text-zinc">{adresseDe(l.x.lots) || l.x.lots.designation}</p>
                      {l.ech && <p className="chiffres text-sm text-zinc">
                        {euros(l.total)} dus le {dateLongue(l.ech.date_echeance)}{l.deja > 0 && ` · déjà réglé ${euros(l.deja)}`}{l.aide > 0 && ` · aide ${l.x.aide_organisme?.toUpperCase()} prévue ${euros(l.aide)}`}{l.arrieres > 0 && ` · reste dû sur les échéances précédentes ${euros(l.arrieres)}`}{!l.regle && ` · ${l.arrieres > 0 ? "total à payer" : "à payer"} ${euros(l.aPayer + l.arrieres)}`}
                      </p>}
                    </div>
                    {l.envoye ? <Etat ton="ok">Envoyé le {dateLongue(l.envoye.slice(0, 10))}</Etat>
                      : !l.ech ? <Etat ton="alerte">Loyer pas encore appelé</Etat>
                      : l.regle ? <Etat ton="ok">Déjà réglé</Etat>
                      : l.adresses.length === 0 ? <Etat ton="alerte">Pas d'adresse e-mail</Etat>
                      : <Etat>À envoyer</Etat>}
                    {l.ech && <a href={`/appels-de-loyer/apercu?bail=${l.x.id}&mois=${mois}`} target="_blank" rel="noopener" className="rounded-full bg-email-pale px-4 py-2 text-sm font-semibold text-email hover:bg-email hover:text-white">
                      Aperçu PDF<span className="sr-only"> de {l.noms}</span></a>}
                  </li>
                );
              })}
            </ul>
            {!gerer && <Message ton="alerte">Votre rôle permet de consulter les appels de loyer, pas de les envoyer.</Message>}
            <p className="text-[15px] text-zinc">Un locataire déjà servi pour ce mois, ou dont le mois est déjà entièrement réglé, n'est jamais relancé par erreur. Sans adresse e-mail, ouvrez l'aperçu PDF pour le remettre vous-même.</p>
          </Formulaire>
        )}
      </Partie>
    </div>
  );
}
