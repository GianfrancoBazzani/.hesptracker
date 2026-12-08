import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, keyVersionOf, parseKeyRing, scrub } from "@/core/secrets";

const k1 = randomBytes(32).toString("base64");
const k2 = randomBytes(32).toString("base64");

describe("encryption of an exchange key", () => {
  it("encrypts, binds the value to its record, and supports a rotation", () => {
    const ring = parseKeyRing("1:" + k1);
    const bind = { userId: "u1", connectionId: "c1", field: "key" as const };
    const enc = encryptSecret(ring, "KRAKEN-PLAIN-KEY", bind);
    expect(enc).not.toContain("KRAKEN-PLAIN-KEY");
    expect(enc).toMatch(/^v1\./);
    expect(decryptSecret(ring, enc, bind)).toBe("KRAKEN-PLAIN-KEY");
    expect(encryptSecret(ring, "KRAKEN-PLAIN-KEY", bind)).not.toBe(enc); // a new IV for each call
    for (const other of [{ ...bind, connectionId: "c2" }, { ...bind, userId: "u2" }, { ...bind, field: "secret" as const }])
      expect(() => decryptSecret(ring, enc, other)).toThrow(); // a value does not decrypt in a different record

    const ring2 = parseKeyRing("1:" + k1 + ",2:" + k2);
    expect(decryptSecret(ring2, enc, bind)).toBe("KRAKEN-PLAIN-KEY"); // an old version decrypts after a rotation
    expect(keyVersionOf(encryptSecret(ring2, "x", bind))).toBe(2); // the new key encrypts
    expect(() => decryptSecret(parseKeyRing("2:" + k2), enc, bind)).toThrow(); // the version is absent

    const [v, iv, tag, ct] = enc.split(".");
    const flip = (s: string) => (s[0] === "A" ? "B" : "A") + s.slice(1);
    for (const changed of [[v, flip(iv), tag, ct], [v, iv, flip(tag), ct], [v, iv, tag, flip(ct)]])
      expect(() => decryptSecret(ring, changed.join("."), bind)).toThrow(); // a changed IV, tag, or ciphertext
  });

  it("refuses an IV or a tag of the wrong length, with a message that holds no part of the value", () => {
    const ring = parseKeyRing("1:" + k1);
    const bind = { userId: "u1", connectionId: "c1", field: "secret" as const };
    const [v, iv, tag, ct] = encryptSecret(ring, "PLAIN-SECRET-456", bind).split(".");
    const short = Buffer.alloc(8).toString("base64url");
    for (const changed of [[v, short, tag, ct], [v, iv, short, ct]]) {
      const err = (() => { try { decryptSecret(ring, changed.join("."), bind); } catch (e) { return e as Error; } })();
      expect(err).toMatchObject({ code: "INTERNAL" });
      expect(err!.message).not.toContain(ct);
      expect(err!.message).not.toContain(k1);
    }
  });

  it("refuses a key ring that is not valid, so that the application does not start with it", () => {
    for (const text of ["", "1:short", "0:" + k1, "1:" + k1 + ",1:" + k2, k1, "x:" + k1])
      expect(() => parseKeyRing(text)).toThrow(/ENCRYPTION_KEYS/);
  });

  it("scrub replaces each secret", () => {
    expect(scrub("EAPI key=PLAIN-KEY-123 sign=PLAIN-SECRET-456", ["PLAIN-KEY-123", "PLAIN-SECRET-456"]))
      .toBe("EAPI key=[removed] sign=[removed]");
  });
});
