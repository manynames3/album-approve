import type Stripe from "stripe";
import { getStripeClient } from "@/server/billing";
import { matchesStarter } from "@/server/billing";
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

  if (event.livemode !== (process.env.STRIPE_MODE === "live"))
    return new Response("Wrong billing mode", { status: 400 });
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
    if (
      sub.metadata.checkoutNonce &&
      studioId &&
      /^studio_[a-f0-9]{32}$/.test(studioId) &&
      item
    ) {
      const valid =
        sub.items.data.length === 1 &&
        item.quantity === 1 &&
        matchesStarter(item.price);
      const status =
        sub.status === "canceled" || sub.status === "incomplete_expired"
          ? "canceled"
          : valid && sub.status === "active"
            ? "active"
            : "past_due";
      await setSubscriptionPlanForStudio({
        studioId,
        checkoutNonce: sub.metadata.checkoutNonce,
        status,
        plan: status === "active" ? "starter" : "free",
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
