import { createShareToken } from "@/server/security";
import {
  loadWorkspace,
  writeWorkspace,
  SaveConflict,
} from "@/server/workspace";
import {
  billingEnabled,
  getStripeClient,
  createCheckoutSession,
} from "@/server/billing";
import { getCurrentUser } from "@/server/auth";
import { planSchema } from "@/server/schema";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const baseUrl = new URL(request.url).origin;
  if (
    request.headers.get("origin") !== baseUrl ||
    baseUrl !== process.env.APP_URL
  )
    return new Response("Invalid origin", { status: 403 });
  const user = await getCurrentUser();

  if (!user) {
    return Response.redirect(new URL("/sign-in", request.url), 303);
  }

  const formData = await request.formData();
  const plan = planSchema.safeParse(formData.get("plan"));
  if (!plan.success || plan.data !== "starter")
    return new Response("Unknown plan", { status: 400 });
  if (!user.emailVerifiedAt)
    return Response.redirect(new URL("/dashboard/settings", baseUrl), 303);
  const back = (status: string) =>
    Response.redirect(
      new URL("/dashboard/billing?checkout=" + status, baseUrl),
      303,
    );
  const stripe = getStripeClient();
  if (!stripe || !billingEnabled(plan.data)) return back("unavailable");
  try {
    const data = await loadWorkspace(user.id);
    const sub = data?.subscriptions[0];
    if (!data || !sub) return back("unavailable");
    if (sub.stripeSubscriptionId && sub.status !== "canceled")
      return back("existing");
    // Reuse an open session even after closing the Stripe tab. A completed
    // session must wait for its webhook, never start a second subscription.
    if (sub.pendingCheckout?.sessionId) {
      const previous = await stripe.checkout.sessions.retrieve(
        sub.pendingCheckout.sessionId,
      );
      if (previous.status === "open" && previous.url)
        return Response.redirect(previous.url, 303);
      if (previous.status !== "expired") return back("pending");
      delete sub.pendingCheckout;
    }
    if (!sub.pendingCheckout) {
      sub.pendingCheckout = { nonce: createShareToken() };
      await writeWorkspace(data);
    }
    const nonce = sub.pendingCheckout.nonce;
    const checkout = await createCheckoutSession({
      plan: plan.data,
      studioId: sub.studioId,
      customerEmail: user.email,
      baseUrl,
      nonce,
    });
    if (!checkout || checkout.status !== "open") return back("unavailable");
    const fresh = await loadWorkspace(user.id);
    const pending = fresh?.subscriptions[0]?.pendingCheckout;
    if (!fresh || pending?.nonce !== nonce) return back("pending");
    pending.sessionId = checkout.id;
    await writeWorkspace(fresh);
    return Response.redirect(checkout.url, 303);
  } catch (error) {
    return back(error instanceof SaveConflict ? "pending" : "unavailable");
  }
}
