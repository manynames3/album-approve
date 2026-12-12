"use server";

import { progress } from "@/server/progress";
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

export async function markReviewedAction(
  token: string,
  revision: string,
  id: string,
) {
  if (typeof token !== "string" || token.length > 160) return null;
  const proof = await getProofByToken(
    token,
    undefined,
    await hasProofAccess(token),
  );
  if (
    !proof ||
    proof.revision !== revision ||
    !proof.spreads.some((s) => s.id === id && !s.sourcePage)
  )
    return null;
  return progress(
    token,
    revision,
    proof.spreads.map((s) => s.id),
    id,
  );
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
    await addCommentByToken({
      ...input,
      accessGranted,
      parentId: formString(formData, "parentId") || undefined,
    });
  } catch (e) {
    if (e instanceof SaveConflict) redirect(path + "?error=changed");
    throw e;
  }
  await recordDemoFunnel("commented", input.token);
  if (formData.get("inline") === "1") return;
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
    const proof = await getProofByToken(
      input.token,
      input.password,
      accessGranted,
    );
    if (!proof || proof.revision !== input.revision) throw new SaveConflict();
    receipt = await submitDecisionByToken({
      reviewed: await progress(
        input.token,
        input.revision,
        proof.spreads.map((s) => s.id),
      ),
      acceptedDigest: formString(formData, "acceptedDigest"),
      ...input,
      accessGranted,
      ipHash: hashIp(headersList.get("x-forwarded-for")),
    });
  } catch (e) {
    if (e instanceof SaveConflict) redirect(path + "?error=changed");
    throw e;
  }
  if (formData.get("inline") === "1") return receipt.id;
  redirect(path + "?receipt=" + receipt.id);
}
