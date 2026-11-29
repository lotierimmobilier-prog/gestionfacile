import { describe, expect, it } from "vitest";
import { corpsSessionPaiement, encoderFormulaire, signerPourStripe, verifierSignatureStripe } from "../stripe";

describe("Stripe", () => {
  it("encode un objet imbriqué au format de formulaire", () => {
    expect(decodeURIComponent(encoderFormulaire({ a: { b: 1 }, c: [{ d: 2 }, { d: 3 }], e: undefined, f: "x y" }))).toBe("a[b]=1&c[0][d]=2&c[1][d]=3&f=x y");
  });
  it("vérifie la signature d'un message récent, et refuse le reste", () => {
    const corps = '{"id":"evt_1"}', t0 = 1_800_000_000_000;
    const e = signerPourStripe("whsec_test", corps, t0);
    expect(verifierSignatureStripe("whsec_test", e, corps, t0)).toBe(true);
    expect(verifierSignatureStripe("whsec_test", e, corps, t0 + 299_000)).toBe(true);
    expect(verifierSignatureStripe("whsec_autre", e, corps, t0)).toBe(false);
    expect(verifierSignatureStripe("whsec_test", e, corps + " ", t0)).toBe(false);
    expect(verifierSignatureStripe("whsec_test", e, corps, t0 + 301_000)).toBe(false);   // rejeu
    expect(verifierSignatureStripe("whsec_test", null, corps, t0)).toBe(false);
    expect(verifierSignatureStripe("", e, corps, t0)).toBe(false);
  });
  it("accepte plusieurs signatures dans l'en-tête (rotation du secret)", () => {
    const corps = "{}", t0 = 1_800_000_000_000, bonne = signerPourStripe("whsec_test", corps, t0);
    expect(verifierSignatureStripe("whsec_test", `${bonne},v1=${"0".repeat(64)}`, corps, t0)).toBe(true);
  });
  it("prépare une session d'abonnement mensuel avec le prix en centimes et les métadonnées", () => {
    const c = corpsSessionPaiement({ organisationId: "org-1", plan: "plus", nomPlan: "Plus", lots: 12, prixCents: 1590, email: "a@exemple.fr", urlSucces: "https://x/s", urlAnnulation: "https://x/a" });
    const texte = decodeURIComponent(encoderFormulaire(c));
    expect(texte).toContain("mode=subscription");
    expect(texte).toContain("line_items[0][price_data][unit_amount]=1590");
    expect(texte).toContain("line_items[0][price_data][recurring][interval]=month");
    expect(texte).toContain("line_items[0][price_data][product_data][name]=Quittancio Plus : 12 logements");
    expect(texte).toContain("subscription_data[metadata][organisation_id]=org-1");
    expect(texte).toContain("client_reference_id=org-1");
  });
});
