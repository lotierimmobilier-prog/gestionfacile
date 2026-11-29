import Link from "next/link";
import { LogoProduit } from "@/components/marque";
import { Carte, LienBouton, Message } from "@/components/ui";
import { accepterInvitation } from "@/lib/actions-equipe";
import { LIBELLE_ROLE } from "@/lib/droits";
import { supabaseServeur } from "@/lib/supabase/serveur";
import type { Role } from "@/lib/types";

export const metadata = { title: "Invitation", robots: { index: false, follow: false } };

// Page d'acceptation d'une invitation à rejoindre un compte. Le lien est secret : il n'ouvre rien sans la connexion de la personne
// invitée, avec l'adresse e-mail à laquelle l'invitation a été envoyée. Un lien inutilisable reçoit toujours le même message.
export default async function Invitation({ params, searchParams }: { params: Promise<{ jeton: string }>; searchParams: Promise<{ echec?: string }> }) {
  const [{ jeton }, { echec }] = await Promise.all([params, searchParams]);
  const supabase = await supabaseServeur();
  const { data: auth } = await supabase.auth.getUser();
  const { data } = auth.user ? await supabase.rpc("lire_invitation", { p_jeton: jeton }) : { data: null };
  const i = data as { valide?: boolean; correspond?: boolean; role?: string; organisation?: string } | null;

  return (
    <main className="min-h-screen bg-lave px-5 pb-16 md:px-8">
      <p className="mx-auto max-w-xl py-6"><LogoProduit /></p>
      <Carte className="mx-auto max-w-xl sm:p-9!">
        <h1 className="text-3xl sm:text-4xl">Invitation</h1>
        {echec && <div className="mt-5"><Message ton="bloquant">Cette invitation n'est plus valable. Demandez-en une nouvelle à la personne qui vous a invité.</Message></div>}
        {!auth.user ? (
          <>
            <p className="mt-3 text-lg text-zinc">Pour répondre à cette invitation, connectez-vous avec l'adresse e-mail à laquelle elle a été envoyée, ou créez un compte avec cette adresse. Puis rouvrez le lien de l'e-mail.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <LienBouton href="/connexion">Se connecter</LienBouton>
              <LienBouton href="/inscription" ton="contour">Créer un compte</LienBouton>
            </div>
          </>
        ) : !i?.valide ? (
          <p className="mt-3 text-lg text-zinc">Cette invitation n'est plus valable : elle a expiré, a déjà servi ou a été annulée. Demandez-en une nouvelle à la personne qui vous a invité.</p>
        ) : !i.correspond ? (
          <>
            <p className="mt-3 text-lg text-zinc">Cette invitation a été envoyée à une autre adresse e-mail que celle de votre compte ({auth.user.email}). Connectez-vous avec l'adresse invitée pour l'accepter.</p>
            <div className="mt-6"><LienBouton href="/connexion" ton="contour">Changer de compte</LienBouton></div>
          </>
        ) : (
          <>
            <p className="mt-3 text-lg text-zinc"><strong className="text-encre">{i.organisation}</strong> vous invite à rejoindre son compte, avec le rôle : <strong className="text-encre">{LIBELLE_ROLE[i.role as Role]?.toLowerCase()}</strong>.</p>
            <p className="mt-3 text-[15px] text-zinc">Vous verrez et pourrez modifier ce que ce rôle permet, rien de plus. Le propriétaire du compte peut retirer votre accès à tout moment.</p>
            <form action={accepterInvitation} className="mt-6 flex flex-wrap gap-3">
              <input type="hidden" name="jeton" value={jeton} />
              <button className="degrade min-h-12 rounded-full px-7 font-semibold text-white hover:brightness-110">Accepter l'invitation</button>
              <Link href="/tableau-de-bord" className="inline-flex min-h-12 items-center px-4 font-semibold text-zinc hover:text-encre">Pas maintenant</Link>
            </form>
          </>
        )}
      </Carte>
    </main>
  );
}
