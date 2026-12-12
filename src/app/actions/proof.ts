"use server";

import { permit } from "@/server/rate-limit";
import { SaveConflict } from "@/server/workspace";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { hashIp } from "@/server/security";
import { recordDemoFunnel } from "@/server/demo-funnel";
import { proofCommentSchema, proofDecisionSchema } from "@/server/schema";
import {
  addCommentByToken,
  getProofByToken,
  submitDecisionByToken,
} from "@/server/store";
import { grantProofAccess, hasProofAccess } from "@/server/proof-access";

function formString(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export async function unlockProofAction(formData: FormData) {
  const token = formString(formData, "token");
  const password = formString(formData, "password");
  if (!(await permit("unlock")) || password.length > 80)
    redirect("/proof/" + encodeURIComponent(token) + "?error=limit");
  const proof = await getProofByToken(token, password);

  if (!proof) {
    redirect(`/proof/${encodeURIComponent(token)}?error=invalid-password`);
  }

  await grantProofAccess(token);
  redirect(`/proof/${encodeURIComponent(token)}`);
}

export async function addProofCommentAction(formData: FormData) {
  const input = proofCommentSchema.parse({
    token: formData.get("token"),
    revision: formData.get("revision"),
    password: formData.get("password") || undefined,
    spreadId: formData.get("spreadId"),
    authorName: formData.get("authorName"),
    authorEmail: formData.get("authorEmail"),
    body: formData.get("body"),
    x: formData.get("x") || undefined,
    y: formData.get("y") || undefined,
  });
  const accessGranted = await hasProofAccess(input.token);

  const path = "/proof/" + encodeURIComponent(input.token);
  if (!(await permit("review"))) redirect(path + "?error=limit");
  try {
    await addCommentByToken({ ...input, accessGranted });
  } catch (e) {
    if (e instanceof SaveConflict) redirect(path + "?error=changed");
    throw e;
  }
  await recordDemoFunnel("commented", input.token);
  redirect(
    path + "?saved=comment#spread-" + encodeURIComponent(input.spreadId),
  );
}

export async function submitProofDecisionAction(formData: FormData) {
  const input = proofDecisionSchema.parse({
    token: formData.get("token"),
    revision: formData.get("revision"),
    password: formData.get("password") || undefined,
    clientName: formData.get("clientName"),
    clientEmail: formData.get("clientEmail"),
    decision: formData.get("decision"),
    confirmed: formData.get("confirmed") === "on",
    message: formData.get("message"),
  });
  const headersList = await headers();
  const accessGranted = await hasProofAccess(input.token);

  const path = "/proof/" + encodeURIComponent(input.token);
  if (!(await permit("review"))) redirect(path + "?error=limit");
  let receipt;
  try {
    receipt = await submitDecisionByToken({
      ...input,
      accessGranted,
      ipHash: hashIp(headersList.get("x-forwarded-for")),
    });
  } catch (e) {
    if (e instanceof SaveConflict) redirect(path + "?error=changed");
    throw e;
  }
  redirect(path + "?receipt=" + receipt.id);
}
