import Link from "next/link";
import { Formulaire } from "@/components/formulaires";
import { Carte, Champ, classeSaisie } from "@/components/ui";
import { connecter } from "@/lib/actions-compte";

export const metadata = { title: "Connexion" };

export default function Connexion() {
  return (
    <Carte className="mx-auto max-w-md">
      <h1 className="text-2xl font-bold">Connexion</h1>
      <Formulaire action={connecter} envoyer="Se connecter" className="mt-5">
        <Champ libelle="Adresse e-mail"><input name="email" type="email" autoComplete="email" required className={classeSaisie} /></Champ>
        <Champ libelle="Mot de passe"><input name="mot_de_passe" type="password" autoComplete="current-password" required className={classeSaisie} /></Champ>
      </Formulaire>
      <p className="mt-5 text-sm text-discret">Pas encore de compte ? <Link href="/inscription" className="font-medium text-marque hover:underline">Créer un compte gratuit</Link></p>
    </Carte>
  );
}
