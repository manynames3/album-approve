import { it, expect, vi, beforeEach, afterEach } from "vitest";
import type Stripe from "stripe";
import { POST } from "@/app/api/stripe/webhook/route";
import {
  getStripeClient,
  createCheckoutSession,
  billingEnabled,
} from "./billing";
const save = vi.hoisted(() => vi.fn());
vi.mock("./store", () => ({ setSubscriptionPlanForStudio: save }));
const studioId = "studio_" + "a".repeat(32);
const secret = "whsec_local_fixture";
const price = {
  id: "price_starter",
  currency: "usd",
  unit_amount: 1200,
  active: true,
  livemode: false,
  recurring: { interval: "month", interval_count: 1 },
} as Stripe.Price;
beforeEach(() => {
  vi.stubEnv("PROOFALBUM_STORAGE", "r2");
  vi.stubEnv("STRIPE_MODE", "test");
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fixture");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", secret);
  vi.stubEnv("STRIPE_STARTER_PRICE_ID", price.id);
  vi.stubEnv("APP_URL", "https://example.test");
  save.mockReset();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
it("refuses wrong modes, unconfigured tiers and mismatched checkout prices", async () => {
  expect(billingEnabled("pro")).toBe(false);
  vi.stubEnv("STRIPE_MODE", "live");
  expect(billingEnabled("starter")).toBe(false);
  vi.stubEnv("STRIPE_MODE", "test");
  const stripe = getStripeClient()!;
  vi.spyOn(stripe.prices, "retrieve").mockResolvedValue({
    ...price,
    unit_amount: 2400,
  } as Stripe.Response<Stripe.Price>);
  const checkout = vi
    .spyOn(stripe.checkout.sessions, "create")
    .mockRejectedValue(new Error("Unexpected checkout"));
  expect(
    await createCheckoutSession({
      plan: "starter",
      studioId,
      customerEmail: "sample@example.test",
      nonce: "test-checkout",
      baseUrl: "https://example.test",
    }),
  ).toBeNull();
  expect(checkout).not.toHaveBeenCalled();
});
it("rejects invalid signatures and rechecks Stripe on webhook retries and cancellation", async () => {
  const stripe = getStripeClient()!;
  const sub = {
    id: "sub_fixture",
    metadata: { studioId, checkoutNonce: "test-checkout" },
    customer: "cus_fixture",
    status: "active",
    items: { data: [{ quantity: 1, price, current_period_end: 1800000000 }] },
  };
  const retrieve = vi
    .spyOn(stripe.subscriptions, "retrieve")
    .mockImplementation(
      async () => sub as unknown as Stripe.Response<Stripe.Subscription>,
    );
  const payload = JSON.stringify({
    type: "customer.subscription.updated",
    livemode: false,
    data: { object: { id: sub.id } },
  });
  const signature = stripe.webhooks.generateTestHeaderString({
    secret,
    payload,
  });
  const post = (header = signature) =>
    POST(
      new Request("https://example.test/api/stripe/webhook", {
        method: "POST",
        headers: { "stripe-signature": header },
        body: payload,
      }),
    );
  expect((await post("invalid")).status).toBe(400);
  expect(retrieve).not.toHaveBeenCalled();
  expect((await post()).status).toBe(200);
  expect(save).toHaveBeenLastCalledWith(
    expect.objectContaining({ studioId, plan: "starter" }),
  );
  sub.status = "past_due";
  await post();
  expect(save).toHaveBeenLastCalledWith(
    expect.objectContaining({ plan: "free", status: "past_due" }),
  );
  sub.status = "canceled";
  await post();
  expect(save).toHaveBeenLastCalledWith(
    expect.objectContaining({ plan: "free", status: "canceled" }),
  );
});
