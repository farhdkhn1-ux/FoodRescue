import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createPaymentSession, verifyMidtransSignature } from "../lib/payment/midtrans.ts";

test("createPaymentSession falls back to structured simulation mode when Midtrans keys are absent", async () => {
  delete process.env.MIDTRANS_SERVER_KEY;
  delete process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY;

  const qris = await createPaymentSession({
    orderId: 42,
    amount: 25000,
    method: "qris",
    buyerEmail: "peternak@example.com",
    buyerName: "Peternak Demo",
    itemName: "Ampas Tahu Segar",
  });

  assert.equal(qris.mode, "simulation");
  assert.equal(qris.orderId, 42);
  assert.equal(qris.amount, 25000);
  assert.ok(qris.paymentReference.startsWith("FR-ORD-42-"));
  assert.ok(qris.qrisPayload && qris.qrisPayload.includes("FOOD RESCUE"));

  const va = await createPaymentSession({
    orderId: 42,
    amount: 25000,
    method: "va_bca",
    buyerEmail: "peternak@example.com",
    buyerName: "Peternak Demo",
    itemName: "Ampas Tahu Segar",
  });

  assert.equal(va.mode, "simulation");
  assert.ok(va.virtualAccountNumber && va.virtualAccountNumber.startsWith("70001"));
});

test("verifyMidtransSignature validates authentic SHA-512 signature and rejects tampered payload", () => {
  process.env.MIDTRANS_SERVER_KEY = "SB-Mid-server-TESTKEY123";
  const orderId = "FR-ORD-99-123456";
  const statusCode = "200";
  const grossAmount = "50000.00";

  const validSig = crypto
    .createHash("sha512")
    .update(`${orderId}${statusCode}${grossAmount}${process.env.MIDTRANS_SERVER_KEY}`)
    .digest("hex");

  assert.equal(
    verifyMidtransSignature({
      orderId,
      statusCode,
      grossAmount,
      signatureKey: validSig,
    }),
    true
  );

  assert.equal(
    verifyMidtransSignature({
      orderId,
      statusCode,
      grossAmount: "1000.00", // tampered amount
      signatureKey: validSig,
    }),
    false
  );

  delete process.env.MIDTRANS_SERVER_KEY;
});
