import { describe, expect, it } from "vitest";
import { rendreFondTransparent } from "../image-signature";

describe("signature et tampon : fond transparent", () => {
  it("rend le blanc transparent, garde l'encre et adoucit les bords", () => {
    const px = new Uint8Array([
      255, 255, 255, 255,   // papier blanc
      20, 30, 120, 255,     // encre bleue
      218, 218, 218, 255,   // gris clair (bord) : à moitié transparent
      240, 238, 236, 255,   // papier légèrement gris : transparent
    ]);
    rendreFondTransparent(px);
    expect(px[3]).toBe(0);
    expect(px[7]).toBe(255);
    expect(px[11]).toBeGreaterThan(0); expect(px[11]).toBeLessThan(255);
    expect(px[15]).toBe(0);
    // Les couleurs ne sont jamais modifiées.
    expect([px[4], px[5], px[6]]).toEqual([20, 30, 120]);
  });
});
