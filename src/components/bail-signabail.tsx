import { LienBouton } from "@/components/ui";

/**
 * Faire le bail et le faire signer avec Signabail, le service partenaire. Quittancio ne fabrique pas de bail lui-même : le bail se rédige et se signe
 * chez Signabail, puis revient tout seul dans les documents de la location quand la liaison est activée (Paramètres). Le bouton n'apparaît que si
 * l'adresse de Signabail est réglée sur le serveur (SIGNABAIL_URL) : sans elle, rien ne s'affiche à tort.
 */
export function BailSignabail({ aUnBail, liaisonDisponible, liaisonActive, gerer }: { aUnBail: boolean; liaisonDisponible: boolean; liaisonActive: boolean; gerer: boolean }) {
  const adresse = process.env.SIGNABAIL_URL?.trim();
  if (!adresse && !aUnBail) return null;
  // Seule une adresse web est acceptée : jamais un lien « javascript: » venu d'un réglage mal saisi.
  const lien = adresse && /^https:\/\/[^\s]+$/i.test(adresse) ? adresse : null;
  return (
    <div className="mt-6 rounded-2xl bg-lave p-5">
      <h3 className="text-lg font-semibold">Bail et signature électronique</h3>
      {aUnBail ? (
        <p className="mt-1 text-[15px] text-zinc">Un bail est rangé dans les documents de cette location. Vous pouvez le partager avec le locataire depuis la liste des documents.</p>
      ) : (
        <>
          <p className="mt-1 text-[15px] text-zinc">Rédigez le bail et faites-le signer à distance avec Signabail, sans impression ni déplacement.
            {liaisonDisponible && liaisonActive ? " Une fois signé, il revient tout seul dans les documents de cette location." : ""}</p>
          {liaisonDisponible && !liaisonActive && gerer && (
            <p className="mt-2 text-[15px] text-zinc">Pour que le bail signé arrive tout seul ici, <a href="/parametres#liaison" className="font-semibold text-email underline-offset-4 hover:underline">activez la liaison avec Signabail</a>.</p>
          )}
          {gerer && lien && <LienBouton href={lien} target="_blank" rel="noopener noreferrer" className="mt-4">Faire le bail avec Signabail<span className="sr-only"> (s'ouvre dans un nouvel onglet)</span></LienBouton>}
        </>
      )}
    </div>
  );
}
