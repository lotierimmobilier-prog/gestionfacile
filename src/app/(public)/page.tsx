import { LienBouton } from "@/components/ui";
import { LOTS_GRATUITS } from "@/lib/offres";

export default function Accueil() {
  return (
    <div className="grid gap-10 py-6 md:grid-cols-[3fr_2fr] md:items-center">
      <div>
        <h1 className="text-4xl font-bold leading-tight sm:text-5xl">Vos loyers, vos quittances, vos échéances. Sans y penser.</h1>
        <p className="mt-4 max-w-xl text-lg text-discret">
          Gérez vos locations en quelques minutes par mois. Gratuit jusqu'à {LOTS_GRATUITS} logements, sans limite de durée.
        </p>
        <div className="mt-7 flex flex-wrap gap-3">
          <LienBouton href="/inscription">Créer mon compte gratuit</LienBouton>
          <LienBouton href="/connexion" ton="contour">J'ai déjà un compte</LienBouton>
        </div>
      </div>
      <ul className="space-y-3 rounded-2xl border border-trait bg-surface p-6 text-[15px]">
        <li><strong className="block">Particulier ou SCI</strong><span className="text-discret">Loyers, quittances, révision, charges et aide à la déclaration.</span></li>
        <li className="border-t border-trait pt-3"><strong className="block">Agence</strong><span className="text-discret">Mandats, comptabilité mandant, comptes rendus de gestion.</span></li>
        <li className="border-t border-trait pt-3"><strong className="block">Baux et états des lieux</strong><span className="text-discret">Reliés à Signabail et à Constatio.</span></li>
      </ul>
    </div>
  );
}
