import Stripe from "stripe";
import type { SubscriptionPlan } from "@/server/types";

export const PLAN_LIMITS: Record<
  SubscriptionPlan,
  {
    label: string;
    price: string;
    activeProjects: number | "unlimited";
    storageGb: number | "unlimited";
    revisionHistory: boolean;
    customBranding: boolean;
  }
> = {
  free: {
    label: "Free",
    price: "$0",
    activeProjects: 1,
    storageGb: 1,
    revisionHistory: false,
    customBranding: false,
  },
  starter: {
    label: "Starter",
    price: "$12/mo",
    activeProjects: 10,
    storageGb: 20,
    revisionHistory: true,
    customBranding: true,
  },
  pro: {
    label: "Pro",
    price: "$29/mo",
    activeProjects: "unlimited",
    storageGb: 100,
    revisionHistory: true,
    customBranding: true,
  },
  studio: {
    label: "Studio",
    price: "$79/mo",
    activeProjects: "unlimited",
    storageGb: "unlimited",
    revisionHistory: true,
    customBranding: true,
  },
};

let stripeClient: Stripe | null = null;

export function getStripeClient() {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!billingConfigured()) return null;

  if (!secretKey) {
    return null;
  }

  if (!stripeClient) {
    stripeClient = new Stripe(secretKey);
  }

  return stripeClient;
}

export function priceEnvForPlan(plan: SubscriptionPlan) {
  return {
    starter: process.env.STRIPE_STARTER_PRICE_ID,
    pro: process.env.STRIPE_PRO_PRICE_ID,
    studio: process.env.STRIPE_STUDIO_PRICE_ID,
    free: undefined,
  }[plan];
}

// Explicit mode prevents a live key from silently enabling a test environment.
export function billingConfigured() {
  const mode = process.env.STRIPE_MODE;
  return (
    process.env.PROOFALBUM_STORAGE === "r2" &&
    (mode === "test" || mode === "live") &&
    !!process.env.STRIPE_SECRET_KEY?.startsWith("sk_" + mode + "_") &&
    !!process.env.STRIPE_WEBHOOK_SECRET?.startsWith("whsec_") &&
    !!process.env.APP_URL?.startsWith("https://")
  );
}

export function billingEnabled(plan: SubscriptionPlan) {
  return (
    billingConfigured() &&
    plan === "starter" &&
    !!priceEnvForPlan(plan)?.startsWith("price_")
  );
}

export async function createCheckoutSession(input: {
  plan: SubscriptionPlan;
  studioId: string;
  customerEmail: string;
  baseUrl: string;
  nonce: string;
}) {
  const stripe = getStripeClient();
  const priceId = priceEnvForPlan(input.plan);

  if (!stripe || !priceId || !billingEnabled(input.plan)) return null;

  const price = await stripe.prices.retrieve(priceId);
  if (!matchesStarter(price)) return null;
  const session = await stripe.checkout.sessions.create(
    {
      mode: "subscription",
      customer_email: input.customerEmail,
      subscription_data: {
        metadata: { studioId: input.studioId, checkoutNonce: input.nonce },
      },
      client_reference_id: input.studioId,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${input.baseUrl}/dashboard/billing?checkout=success`,
      cancel_url: `${input.baseUrl}/dashboard/billing?checkout=cancelled`,
      metadata: {
        studioId: input.studioId,
        plan: input.plan,
      },
    },
    {
      idempotencyKey: ["studio", input.studioId, priceId, input.nonce].join(
        ":",
      ),
    },
  );

  return session.url
    ? {
        mode: "stripe" as const,
        url: session.url,
        id: session.id,
        status: session.status,
      }
    : null;
}

export function matchesStarter(price: Stripe.Price) {
  return (
    price.id === priceEnvForPlan("starter") &&
    price.active &&
    price.currency === "usd" &&
    price.unit_amount === 1200 &&
    price.recurring?.interval === "month" &&
    price.recurring.interval_count === 1 &&
    price.livemode === (process.env.STRIPE_MODE === "live")
  );
}
