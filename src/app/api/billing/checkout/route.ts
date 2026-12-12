import { createCheckoutSession } from "@/server/billing";
import { getCurrentUser } from "@/server/auth";
import { planSchema } from "@/server/schema";
import { getDashboardData } from "@/server/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const baseUrl = new URL(request.url).origin;
  if (request.headers.get("origin") !== baseUrl)
    return new Response("Invalid origin", { status: 403 });
  const user = await getCurrentUser();

  if (!user) {
    return Response.redirect(new URL("/sign-in", request.url), 303);
  }

  const formData = await request.formData();
  const plan = planSchema.parse(formData.get("plan"));
  const { studio, subscription } = await getDashboardData(user.id);
  if (subscription?.stripeSubscriptionId && subscription.status !== "canceled")
    return Response.redirect(
      new URL("/dashboard/billing?checkout=existing", baseUrl),
      303,
    );
  const checkout = await createCheckoutSession({
    plan,
    studioId: studio.id,
    customerEmail: user.email,
    baseUrl: new URL("/", request.url).origin,
  });

  return Response.redirect(
    checkout?.url ||
      new URL("/dashboard/billing?checkout=unavailable", baseUrl),
    303,
  );
}
