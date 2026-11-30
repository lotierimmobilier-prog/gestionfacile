import { createSign, generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { construireJwt, formeDeLaCle, normaliserPem } from "../open-banking";

// La clé privée de l'agrégateur arrive par une variable d'environnement : selon l'hébergeur, ses retours à la ligne sont perdus ou transformés.
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const signer = (pem: string) => createSign("RSA-SHA256").update("essai").sign(pem).toString("base64");
const reference = signer(privateKey);

describe("normaliserPem : la clé reste utilisable, quelle que soit sa forme", () => {
  it("PEM d'origine", () => expect(signer(normaliserPem(privateKey))).toBe(reference));
  it("retours à la ligne remplacés par des « \\n » littéraux", () => expect(signer(normaliserPem(privateKey.trim().replace(/\n/g, "\\n")))).toBe(reference));
  it("retours à la ligne remplacés par des espaces", () => expect(signer(normaliserPem(privateKey.trim().replace(/\n/g, " ")))).toBe(reference));
  it("retours à la ligne supprimés", () => expect(signer(normaliserPem(privateKey.trim().replace(/\n/g, "")))).toBe(reference));
  it("retours à la ligne Windows et espaces en trop", () => expect(signer(normaliserPem(`  ${privateKey.trim().replace(/\n/g, "\r\n")}  \r\n`))).toBe(reference));
  it("un jeton d'accès se construit avec la clé abîmée", () => {
    const jeton = construireJwt("app", normaliserPem(privateKey.trim().replace(/\n/g, " ")), 1_700_000_000);
    expect(jeton.split(".")).toHaveLength(3);
  });
  it("le corps seul, en base64 sur une seule ligne (sans en-tête)", () => {
    const corps = privateKey.split("\n").filter((l) => l && !l.startsWith("-----")).join("");
    expect(signer(normaliserPem(corps))).toBe(reference);
    expect(signer(normaliserPem(`  ${corps}  `))).toBe(reference);
  });
  it("un texte court qui n'est pas un PEM n'est pas pris pour une clé", () => expect(normaliserPem("abc123")).toBe("abc123"));
  it("la forme de la clé se décrit sans la révéler", () => {
    const f = formeDeLaCle(privateKey);
    expect(f).toMatchObject({ entete: true, pied: true });
    expect(JSON.stringify(f)).not.toContain(privateKey.split("\n")[1]);
    expect(formeDeLaCle("-----BEGIN PRIVATE KEY-----")).toMatchObject({ entete: true, pied: false, lignes: 1 });
    expect(formeDeLaCle(undefined).longueur).toBe(0);
  });
  it("un texte qui n'est pas un PEM est rendu tel quel", () => expect(normaliserPem("  pas une cle  ")).toBe("pas une cle"));
});
