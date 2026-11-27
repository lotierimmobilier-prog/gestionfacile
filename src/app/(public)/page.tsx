import { Etat, LienBouton, Plaque } from "@/components/ui";
import { LOTS_GRATUITS } from "@/lib/offres";

// L'ouverture montre l'objet du produit : le registre d'un bailleur, deux logements, leurs plaques.
const REGISTRE = [
  { numero: "12", nom: "Appartement T2", adresse: "12 rue des Lilas, Lyon", etat: "Loyer de novembre reçu", ton: "ok" as const },
  { numero: "4", nom: "Studio meublé", adresse: "4 place du Marché, Villeurbanne", etat: "Quittance envoyée", ton: "ok" as const },
];

export default function Accueil() {
  return (
    <div className="space-y-14">
      <div className="max-w-3xl">
        <h1 className="text-5xl sm:text-7xl">Tenez le registre de vos locations sans y passer vos soirées.</h1>
        <p className="mt-6 max-w-xl text-lg">
          Loyers, quittances, révision annuelle, charges : l'outil prépare, vous validez.
          Gratuit pour {LOTS_GRATUITS} logements, sans limite de durée.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
          <LienBouton href="/inscription">Créer mon compte gratuit</LienBouton>
          <LienBouton href="/connexion" ton="discret">J'ai déjà un compte</LienBouton>
        </div>
      </div>

      <div>
        <ul className="border-t-2 border-encre">
          {REGISTRE.map((l) => (
            <li key={l.numero} className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-filet py-4">
              <Plaque taille="g" numero={l.numero} />
              <div className="flex-1 basis-56">
                <p className="text-lg font-semibold">{l.nom}</p>
                <p className="text-zinc">{l.adresse}</p>
              </div>
              <Etat ton={l.ton}>{l.etat}</Etat>
            </li>
          ))}
          <li className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-filet py-4">
            <Plaque taille="g" libre />
            <p className="flex-1 basis-56 text-zinc">Un troisième logement ? L'offre Plus prend le relais. Les agences disposent de l'offre Pro, sans limite.</p>
          </li>
        </ul>
        <p className="mt-4 text-[15px] text-zinc">Vos baux se rédigent avec Signabail et vos états des lieux avec Constatio, depuis la fiche du logement.</p>
      </div>
    </div>
  );
}
