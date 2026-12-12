"use server";
import { after } from "next/server";
import { redirect } from "next/navigation";
import { clearSession, getCurrentUser } from "@/server/auth";
import { permit } from "@/server/rate-limit";
import { emailSchema } from "@/server/schema";
import {
  generateBackupCode,
  sendAccountCode,
  resetPassword,
  verifyEmail,
} from "@/server/recovery";
import { SaveConflict } from "@/server/workspace";

export async function generateCodeAction(
  _state: { code?: string; error?: string },
  form: FormData,
) {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (!(await permit("account")))
    return { error: "Too many attempts. Try again in a minute." };
  const password = String(form.get("password") || "");
  try {
    const code =
      password.length <= 128 && (await generateBackupCode(user.id, password));
    return code ? { code } : { error: "Check your current password." };
  } catch (e) {
    if (e instanceof SaveConflict)
      return { error: "Refresh settings and try again." };
    throw e;
  }
}

export async function verificationAction(form: FormData) {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (!(await permit("account"))) redirect("/dashboard/settings?email=limit");
  const code = String(form.get("code") || "").trim();
  const result = form.has("code")
    ? code.length === 32 && (await verifyEmail(user.id, code))
      ? "verified"
      : "invalid"
    : (await sendAccountCode(user.email, "verify"))
      ? "sent"
      : "retry";
  redirect("/dashboard/settings?email=" + result);
}

export async function requestResetAction(form: FormData) {
  const email = emailSchema.safeParse(form.get("email"));
  if ((await permit("account")) && email.success) {
    after(async () => {
      try {
        await sendAccountCode(email.data, "reset");
      } catch {
        console.warn("Recovery request failed");
      }
    });
  }
  redirect("/recover?status=requested");
}

export async function resetPasswordAction(form: FormData) {
  if (!(await permit("account"))) redirect("/recover?status=limit");
  const email = emailSchema.safeParse(form.get("email"));
  const code = String(form.get("code") || "").trim();
  const password = String(form.get("password") || "");
  if (password !== form.get("confirm")) redirect("/recover?status=mismatch");
  if (!email.success || !(await resetPassword(email.data, code, password)))
    redirect("/recover?status=invalid");
  await clearSession();
  redirect("/sign-in?reset=done");
}
