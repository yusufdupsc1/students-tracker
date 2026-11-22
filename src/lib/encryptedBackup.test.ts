import { describe, it, expect } from "vitest";
import { encryptBackup, decryptBackup } from "./encryptedBackup";

describe("encryptedBackup", () => {
  it("roundtrips a small payload", async () => {
    const json = JSON.stringify({ hello: "world" });
    const enc = await encryptBackup(json, "p@ssw0rd");
    expect(enc.iv).toBeTruthy();
    expect(enc.salt).toBeTruthy();
    expect(enc.ciphertext).toBeTruthy();
    expect(await decryptBackup(enc, "p@ssw0rd")).toBe(json);
  });

  it("roundtrips a large payload without stack overflow", async () => {
    // Regression: bufferToBase64 used String.fromCharCode(...bytes), which
    // throws RangeError on real-world backup sizes. Must be chunked.
    const json = JSON.stringify({ data: "x".repeat(500_000) });
    const enc = await encryptBackup(json, "p@ssw0rd");
    expect(await decryptBackup(enc, "p@ssw0rd")).toBe(json);
  });

  it("fails with the wrong password", async () => {
    const enc = await encryptBackup("secret", "right");
    await expect(decryptBackup(enc, "wrong")).rejects.toThrow();
  });
});
