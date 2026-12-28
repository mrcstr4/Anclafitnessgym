import test from "node:test";
import assert from "node:assert/strict";
import { parsePaymentProof, toPaymentProofBuffer } from "../src/modules/payments/paymentProof.js";

test("payment proof accepts JPEG, PNG, and WebP files with matching signatures", () => {
  const proofs = [
    { mimetype: "image/jpeg", buffer: Buffer.from([0xff, 0xd8, 0xff, 0x00]) },
    { mimetype: "image/png", buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
    { mimetype: "image/webp", buffer: Buffer.from("RIFF0000WEBP", "ascii") }
  ];

  for (const proof of proofs) {
    assert.deepEqual(parsePaymentProof(proof), {
      contentType: proof.mimetype,
      data: proof.buffer
    });
  }
});

test("payment proof rejects files whose content does not match the declared image type", () => {
  assert.throws(
    () => parsePaymentProof({ mimetype: "image/png", buffer: Buffer.from("not an image") }),
    /not a valid JPEG, PNG, or WebP image/
  );
});

test("MongoDB binary proof values are sent as their raw image bytes", () => {
  const imageBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
  const mongoBinary = { buffer: Buffer.concat([imageBytes, Buffer.alloc(8)]), position: imageBytes.length };

  assert.deepEqual(toPaymentProofBuffer(mongoBinary), imageBytes);
  assert.deepEqual(toPaymentProofBuffer(imageBytes), imageBytes);
  assert.throws(() => toPaymentProofBuffer({ buffer: "invalid", position: 0 }), /unsupported binary format/);
});
