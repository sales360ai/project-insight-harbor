const orderPattern = /^order_[A-Za-z0-9]{8,64}$/;
const paymentPattern = /^pay_[A-Za-z0-9]{8,64}$/;

async function validSignature(body: ArrayBuffer, signature: string, secret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const bytes = Uint8Array.from(signature.match(/../g) ?? [], (pair) => parseInt(pair, 16));
  return crypto.subtle.verify("HMAC", key, bytes, body);
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const signature = request.headers.get("x-razorpay-signature") ?? "";
  if (!/^[a-f0-9]{64}$/i.test(signature)) return new Response(null, { status: 401 });

  const secret = Deno.env.get("RAZORPAY_TEST_WEBHOOK_SECRET");
  const legacyOrderId = Deno.env.get("RAZORPAY_TEST_ORDER_ID") ?? "";
  if (!secret) return new Response(null, { status: 503 });

  try {
    const body = await request.arrayBuffer();
    if (body.byteLength > 65536) return new Response(null, { status: 413 });
    if (!(await validSignature(body, signature, secret))) {
      return new Response(null, { status: 401 });
    }

    let event;
    try {
      event = JSON.parse(new TextDecoder().decode(body));
    } catch {
      return new Response(null, { status: 400 });
    }
    const payment = event?.payload?.payment?.entity;
    if (
      event?.event !== "payment.captured" ||
      typeof payment?.order_id !== "string" ||
      !orderPattern.test(payment.order_id) ||
      payment?.status !== "captured" ||
      payment?.captured !== true ||
      payment?.amount !== 200 ||
      payment?.currency !== "INR" ||
      typeof payment?.id !== "string" ||
      !paymentPattern.test(payment.id)
    ) {
      return new Response(null, { status: 204 });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) return new Response(null, { status: 503 });
    const orderId = payment.order_id;
    if (orderId !== legacyOrderId) {
      const scoped = await fetch(`${supabaseUrl}/rest/v1/rpc/command_capture_scoped_razorpay_receipt`, {
        method: "POST",
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ _order: orderId, _payment: payment.id }),
        signal: AbortSignal.timeout(10000),
      });
      return new Response(null, { status: scoped.ok ? 204 : 503 });
    }
    const result = await fetch(`${supabaseUrl}/rest/v1/command_records?on_conflict=reference`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
        Prefer: "resolution=ignore-duplicates,return=minimal",
      },
      body: JSON.stringify({
        reference: `ORD-RAZORPAY-TEST-${orderId}`,
        module: "orders",
        title: "Razorpay ₹2 checkout (Test Mode)",
        source: "Razorpay Test Mode",
        status: "Completed",
        environment: "Test",
        is_demo: false,
        amount: 0,
        details: {
          currency: "INR",
          payment_method: "Razorpay Test Mode",
          verified_payment_status: "Test captured",
          provider_confirmed: true,
          transaction_reference: payment.id,
          razorpay_order_id: orderId,
          test_amount_paise: 200,
        },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    return new Response(null, { status: result.ok ? 204 : 503 });
  } catch {
    return new Response(null, { status: 503 });
  }
});
