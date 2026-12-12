import { getStripeClient } from "@/server/billing";
import { getCurrentUser } from "@/server/auth";
import { getDashboardData } from "@/server/store";
export async function POST(request: Request) {
  const origin = new URL(request.url).origin;
  if (
    origin !== process.env.APP_URL ||
    request.headers.get("origin") !== origin
  )
    return new Response("Invalid origin", { status: 403 });
  const user = await getCurrentUser();
  if (!user?.emailVerifiedAt)
    return new Response("Verify your email first", { status: 403 });
  const stripe = getStripeClient();
  const { subscription } = await getDashboardData(user.id);
  const customer = subscription?.stripeCustomerId;
  if (!stripe || !customer)
    return new Response("Billing unavailable", { status: 409 });
  const session = await stripe.billingPortal.sessions
    .create({ customer, return_url: origin + "/dashboard/billing" })
    .catch(() => null);
  return Response.redirect(
    session?.url || origin + "/dashboard/billing?checkout=unavailable",
    303,
  );
}
