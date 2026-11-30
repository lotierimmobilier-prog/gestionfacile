import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

// L'ouverture de la connexion bancaire : désactivée par défaut, réservée à l'administration tant que la restriction de l'agrégateur n'est pas levée.
async function charger(env: Record<string, string | undefined>) {
  vi.resetModules();
  for (const cle of ["ENABLE_BANKING_APP_ID", "ENABLE_BANKING_CLE_PRIVEE", "ENABLE_BANKING_OUVERT"]) {
    if (env[cle] === undefined) vi.stubEnv(cle, ""); else vi.stubEnv(cle, env[cle]);
  }
  return import("../open-banking-api");
}
afterEach(() => vi.unstubAllEnvs());

const IDENTIFIANTS = { ENABLE_BANKING_APP_ID: "app", ENABLE_BANKING_CLE_PRIVEE: "-----BEGIN PRIVATE KEY-----\nx\n-----END PRIVATE KEY-----" };

describe("connexion bancaire : qui peut la voir", () => {
  it("sans identifiants de l'agrégateur, personne", async () => {
    const m = await charger({});
    expect(m.synchroProposee(true)).toBe(false);
    expect(m.synchroProposee(false)).toBe(false);
  });
  it("identifiants réglés mais pas ouverte au public : l'administration seule", async () => {
    const m = await charger(IDENTIFIANTS);
    expect(m.ouverteAuPublic()).toBe(false);
    expect(m.synchroProposee(true)).toBe(true);
    expect(m.synchroProposee(false)).toBe(false);
  });
  it("ouverte au public : tout le monde", async () => {
    const m = await charger({ ...IDENTIFIANTS, ENABLE_BANKING_OUVERT: "oui" });
    expect(m.synchroProposee(false)).toBe(true);
  });
  it("seul « oui » ouvre (pas « non », pas vide)", async () => {
    for (const v of ["non", "", "true", "1"]) expect((await charger({ ...IDENTIFIANTS, ENABLE_BANKING_OUVERT: v })).ouverteAuPublic()).toBe(false);
    expect((await charger({ ...IDENTIFIANTS, ENABLE_BANKING_OUVERT: " OUI " })).ouverteAuPublic()).toBe(true);
  });
  it("même ouverte au public, sans identifiants rien n'est proposé", async () => {
    const m = await charger({ ENABLE_BANKING_OUVERT: "oui" });
    expect(m.synchroProposee(true)).toBe(false);
  });
});
