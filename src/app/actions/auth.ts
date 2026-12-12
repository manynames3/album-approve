"use server";

import { redirect } from "next/navigation";
import { authSchema } from "@/server/schema";
import { setSession, clearSession } from "@/server/auth";
import {
  authenticateStudio,
  registerStudio,
  readData,
  DEMO_USER_ID,
} from "@/server/store";
import { SaveConflict, isCloud } from "@/server/workspace";
import { isSafeEqual } from "@/server/security";
import { permit } from "@/server/rate-limit";

export async function signInAction(formData: FormData) {
  if (!(await permit("account"))) redirect("/sign-in?error=limit");
  const input = authSchema.safeParse(Object.fromEntries(formData));
  if (!input.success) redirect("/sign-in?error=invalid");
  const { email, password } = input.data;
  const session =
    process.env.PROOFALBUM_LOCAL_DEMO === "1" &&
    !isCloud() &&
    email === "demo@proofalbum.test"
      ? { id: DEMO_USER_ID, version: 0 }
      : await authenticateStudio(email, password);
  if (session?.id === DEMO_USER_ID) await readData();
  if (!session) redirect("/sign-in?error=invalid");
  await setSession(session.id, session.version);
  redirect("/dashboard");
}

export async function signUpAction(formData: FormData) {
  if (!(await permit("account"))) redirect("/sign-up?error=limit");
  const input = authSchema.safeParse(Object.fromEntries(formData));
  if (
    !input.success ||
    !input.data.name ||
    input.data.email.toLowerCase() === "demo@proofalbum.test"
  )
    redirect("/sign-up?error=invalid");
  if (isCloud()) {
    const invite = process.env.PROOFALBUM_INVITE;
    if (
      !invite ||
      invite.length < 24 ||
      !isSafeEqual(String(formData.get("invite") || ""), invite)
    )
      redirect("/sign-up?error=invite");
  }
  let id: string;
  try {
    id = await registerStudio(
      input.data.name,
      input.data.email,
      input.data.password,
    );
  } catch (e) {
    if (e instanceof SaveConflict) redirect("/sign-up?error=existing");
    throw e;
  }
  await setSession(id);
  redirect("/dashboard");
}

export async function signOutAction() {
  await clearSession();
  redirect("/");
}
