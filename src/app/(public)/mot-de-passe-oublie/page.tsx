import Link from "next/link";
import { Formulaire } from "@/components/formulaires";
import { Champ, classeSaisie } from "@/components/ui";
import { demanderNouveauMotDePasse } from "@/lib/actions-compte";

export const metadata = { title: "Mot de passe oublié", robots: { index: false, follow: true } };

export default function MotDePasseOublie() {
  return (
    <div className="mx-auto w-full max-w-md rounded-(--radius-carte) border border-filet bg-page p-6 sm:p-9">
      <h1 className="text-4xl">Mot de passe oublié</h1>
      <p className="mt-2 text-zinc">Indiquez l'adresse e-mail de votre compte : nous vous envoyons un lien pour choisir un nouveau mot de passe.</p>
      <Formulaire action={demanderNouveauMotDePasse} envoyer="Recevoir le lien" className="mt-8">
        <Champ libelle="Adresse e-mail"><input name="email" type="email" autoComplete="email" required className={classeSaisie} /></Champ>
      </Formulaire>
      <p className="mt-6 text-[15px] text-zinc"><Link href="/connexion" className="font-semibold text-email underline-offset-4 hover:underline">Revenir à la connexion</Link></p>
    </div>
  );
}
