import Link from "next/link";
import { Formulaire } from "@/components/formulaires";
import { Champ, classeSaisie } from "@/components/ui";
import { connecter } from "@/lib/actions-compte";

export const metadata = { title: "Connexion", robots: { index: false, follow: true }, alternates: { canonical: "/connexion" } };

export default function Connexion() {
  return (
    <div className="max-w-md">
      <h1 className="text-5xl">Connexion</h1>
      <Formulaire action={connecter} envoyer="Se connecter" className="mt-8">
        <Champ libelle="Adresse e-mail"><input name="email" type="email" autoComplete="email" required className={classeSaisie} /></Champ>
        <Champ libelle="Mot de passe"><input name="mot_de_passe" type="password" autoComplete="current-password" required className={classeSaisie} /></Champ>
      </Formulaire>
      <p className="mt-6 text-[15px] text-zinc">Pas encore de compte ? <Link href="/inscription" className="font-semibold text-email underline underline-offset-4">Créer un compte gratuit</Link></p>
    </div>
  );
}
