import Link from "next/link";
import { Formulaire } from "@/components/formulaires";
import { Champ, Message, classeSaisie } from "@/components/ui";
import { connecter } from "@/lib/actions-compte";

export const metadata = { title: "Connexion", robots: { index: false, follow: true }, alternates: { canonical: "/connexion" } };

export default async function Connexion({ searchParams }: { searchParams: Promise<{ lien?: string }> }) {
  const expire = (await searchParams).lien === "expire";
  return (
    <div className="mx-auto w-full max-w-md rounded-(--radius-carte) border border-filet bg-page p-6 sm:p-9">
      <h1 className="text-[32px] sm:text-4xl">Connexion</h1>
      {expire && <div className="mt-5"><Message ton="alerte">Ce lien n'est plus valable : il a déjà servi ou il a expiré. Redemandez-en un.</Message></div>}
      <Formulaire action={connecter} envoyer="Se connecter" className="mt-8">
        <Champ libelle="Adresse e-mail"><input name="email" type="email" autoComplete="email" required className={classeSaisie} /></Champ>
        <Champ libelle="Mot de passe"><input name="mot_de_passe" type="password" autoComplete="current-password" required className={classeSaisie} /></Champ>
      </Formulaire>
      <p className="mt-6 text-[15px]"><Link href="/mot-de-passe-oublie" className="font-semibold text-email underline-offset-4 hover:underline">Mot de passe oublié ?</Link></p>
      <p className="mt-2 text-[15px] text-zinc">Pas encore de compte ? <Link href="/inscription" className="font-semibold text-email underline-offset-4 hover:underline">Créer un compte gratuit</Link></p>
    </div>
  );
}
