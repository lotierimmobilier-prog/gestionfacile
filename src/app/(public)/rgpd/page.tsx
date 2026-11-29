import { redirect } from "next/navigation";

// Adresse courte : la page RGPD est la politique de confidentialité.
export default function Rgpd() { redirect("/confidentialite"); }
