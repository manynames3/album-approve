import type Stripe from "stripe";
import { getStripeClient } from "@/server/billing";
import { priceEnvForPlan } from "@/server/billing";
import { setSubscriptionPlanForStudio } from "@/server/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const stripe = getStripeClient();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = request.headers.get("stripe-signature");
  const body = await request.text();

  if (!stripe || !webhookSecret)
    return new Response("Billing disabled", { status: 503 });
  if (!signature) return new Response("Missing signature", { status: 400 });

  let event: Stripe.Event;

  try {
    event = await stripe.webhooks.constructEventAsync(
      body,
      signature,
      webhookSecret,
    );
  } catch {
    return new Response("Invalid Stripe signature", { status: 400 });
  }

  let id: string | undefined;
  if (
    event.type === "checkout.session.completed" ||
    event.type === "invoice.paid" ||
    event.type === "invoice.payment_failed"
  ) {
    const source =
      event.type === "checkout.session.completed"
        ? event.data.object.subscription
        : event.data.object.parent?.subscription_details?.subscription;
    id = typeof source === "string" ? source : source?.id;
  } else if (
    event.type === "customer.subscription.created" ||
    event.type === "customer.subscription.updated" ||
    event.type === "customer.subscription.deleted"
  ) {
    id = event.data.object.id;
  }
  if (id) {
    // Retrieve the current subscription so retries and reordered events converge.
    const sub = await stripe.subscriptions.retrieve(id);
    const studioId = sub.metadata.studioId;
    const item = sub.items.data[0];
    const plan = (["starter", "pro", "studio"] as const).find(
      (p) => priceEnvForPlan(p) === item?.price.id,
    );
    if (studioId && plan) {
      const status =
        sub.status === "active" ||
        sub.status === "trialing" ||
        sub.status === "canceled"
          ? sub.status
          : "past_due";
      await setSubscriptionPlanForStudio({
        studioId,
        status,
        plan: status === "active" || status === "trialing" ? plan : "free",
        stripeCustomerId:
          typeof sub.customer === "string" ? sub.customer : sub.customer.id,
        stripeSubscriptionId: id,
        currentPeriodEnd: new Date(
          item.current_period_end * 1000,
        ).toISOString(),
      });
    }
  }
  return Response.json({ received: true });
}
