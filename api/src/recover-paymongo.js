import { createClient } from "@supabase/supabase-js";

const CHECKOUT_ID = "cs_9e6946063b2ab44ed818be37";
const EXPECTED_RESERVATION_ID = 4;
const EXPECTED_AMOUNT_CENTS = 55440;

const required = [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "PAYMONGO_SECRET_KEY"
];

for (const name of required) {
  if (!process.env[name]) {
    throw new Error(`Missing ${name}`);
  }
}

const secret = process.env.PAYMONGO_SECRET_KEY;

if (!secret.startsWith("sk_test_")) {
  throw new Error("Only PayMongo Test Mode is allowed.");
}

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false
    }
  }
);

async function recoverPayment() {
  console.log("[RECOVERY] Verifying existing checkout...");

  // 1. Retrieve the original checkout
  const { data: checkout, error: checkoutError } =
    await supabase
      .from("paymongo_checkouts")
      .select("*")
      .eq("checkout_id", CHECKOUT_ID)
      .single();

  if (checkoutError) throw checkoutError;

  if (
    Number(checkout.reservation_id) !== EXPECTED_RESERVATION_ID ||
    Number(checkout.amount_cents) !== EXPECTED_AMOUNT_CENTS ||
    checkout.currency !== "PHP" ||
    checkout.service_only !== true
  ) {
    throw new Error("Stored checkout details do not match.");
  }

  if (checkout.checkout_status === "paid") {
    console.log("[RECOVERY] Checkout already settled.");
    return;
  }

  if (checkout.checkout_status !== "pending") {
    throw new Error("Checkout is not pending.");
  }

  // 2. Verify payment directly with PayMongo
  const response = await fetch(
    `https://api.paymongo.com/v1/checkout_sessions/${CHECKOUT_ID}`,
    {
      headers: {
        Authorization:
          `Basic ${Buffer.from(`${secret}:`).toString("base64")}`,
        Accept: "application/json"
      }
    }
  );

  if (!response.ok) {
    throw new Error(`PayMongo verification failed: ${response.status}`);
  }

  const provider = await response.json();

  if (
    provider.data?.id !== CHECKOUT_ID ||
    provider.data?.attributes?.livemode !== false
  ) {
    throw new Error("Invalid PayMongo checkout or payment mode.");
  }

  const payments = provider.data.attributes.payments || [];

  const paidPayments = payments.filter(
    payment => payment.attributes?.status === "paid"
  );

  if (paidPayments.length !== 1) {
    throw new Error("Expected exactly one confirmed paid payment.");
  }

  const payment = paidPayments[0];

  if (
    Number(payment.attributes.amount) !== EXPECTED_AMOUNT_CENTS ||
    payment.attributes.currency !== "PHP" ||
    payment.attributes.livemode !== false
  ) {
    throw new Error("PayMongo payment verification failed.");
  }

  console.log("[RECOVERY] PayMongo payment verified:", {
    paymentId: payment.id,
    amountCents: payment.attributes.amount,
    currency: payment.attributes.currency
  });

  // 3. Prevent duplicate payment records
  const { data: existing, error: existingError } =
    await supabase
      .from("payments")
      .select("payment_id")
      .eq("gateway_reference", payment.id)
      .limit(1);

  if (existingError) throw existingError;

  if (existing.length) {
    throw new Error("Payment already exists in the database.");
  }

  // 4. Confirm outstanding service charges
  const { data: lines, error: linesError } =
    await supabase
      .from("bill_lines")
      .select("amount")
      .eq("bill_id", checkout.bill_id)
      .eq("paid", false)
      .not("service_request_id", "is", null)
      .is("payment_id", null);

  if (linesError) throw linesError;

  const unpaidCents = (lines || []).reduce(
    (sum, line) => sum + Math.round(Number(line.amount) * 100),
    0
  );

  if (unpaidCents !== EXPECTED_AMOUNT_CENTS) {
    throw new Error("Outstanding service amount has changed.");
  }

  console.log("[RECOVERY] Database amount verified.");

  // 5. Settle using the existing atomic SQL function
  const { data: result, error: settlementError } =
    await supabase.rpc("complete_paymongo_payment", {
      p_checkout_id: CHECKOUT_ID,
      p_payment_id: payment.id,
      p_event_id: `reconciliation:${CHECKOUT_ID}`,
      p_payload: {
        source: "manual_reconciliation",
        reason: "Missing PayMongo webhook delivery",
        checkout_id: CHECKOUT_ID,
        payment_id: payment.id,
        amount_cents: EXPECTED_AMOUNT_CENTS,
        currency: "PHP",
        verified_at: new Date().toISOString()
      }
    });

  if (settlementError) throw settlementError;

  console.log("[RECOVERY] Settlement result:", result);

  // 6. Verify final checkout status
  const { data: finalCheckout, error: finalError } =
    await supabase
      .from("paymongo_checkouts")
      .select("checkout_status,payment_id,completed_at")
      .eq("checkout_id", CHECKOUT_ID)
      .single();

  if (finalError) throw finalError;

  console.log("[RECOVERY] Final checkout:", finalCheckout);

  if (finalCheckout.checkout_status !== "paid") {
    throw new Error("Settlement status was not confirmed.");
  }

  console.log("[RECOVERY] SUCCESS");
}

recoverPayment().catch(error => {
  console.error("[RECOVERY FAILED]", error.message);
  process.exitCode = 1;
});