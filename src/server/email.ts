import { Resend } from "resend";
import { recordEmailEvent } from "@/server/store";
import type { EmailEventType } from "@/server/types";

let resendClient: Resend | null = null;

function getResendClient() {
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    return null;
  }

  if (!resendClient) {
    resendClient = new Resend(apiKey);
  }

  return resendClient;
}

export function emailEnabled() {
  return Boolean(
    process.env.PROOFALBUM_STORAGE === "r2" &&
    process.env.RESEND_API_KEY &&
    process.env.EMAIL_FROM &&
    process.env.APP_URL?.startsWith("https://"),
  );
}

export async function deliver(to: string, subject: string, content: string) {
  if (!emailEnabled()) return false;
  try {
    const result = await getResendClient()!.emails.send({
      from: process.env.EMAIL_FROM!,
      to,
      subject,
      html: renderEmailShell({ subject, content }),
    });
    if (!result.error && result.data?.id) return true;
  } catch {
    /* Do not log email addresses, recovery codes or proof URLs. */
  }
  console.warn("Transactional email was not accepted");
  return false;
}

export async function sendEmailOrLog(input: {
  studioId: string;
  projectId?: string;
  to: string;
  subject: string;
  html: string;
  type: EmailEventType;
}) {
  if (!(await deliver(input.to, input.subject, input.html))) return false;
  await recordEmailEvent({
    studioId: input.studioId,
    projectId: input.projectId,
    to: input.to,
    subject: input.subject,
    type: input.type,
  }).catch(() => console.warn("Could not record email activity"));
  return true;
}

function renderEmailShell(input: { subject: string; content: string }) {
  return `<!doctype html>
<html>
  <body style="margin:0;background:#f4f4f5;font-family:Inter,Arial,sans-serif;color:#18181b;">
    <div style="display:none;max-height:0;overflow:hidden;">${escapeHtml(input.subject)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e4e4e7;border-radius:8px;overflow:hidden;">
            <tr>
              <td style="padding:20px 24px;border-bottom:1px solid #e4e4e7;">
                <strong style="font-size:16px;">Album Approve</strong>
              </td>
            </tr>
            <tr>
              <td style="padding:24px;font-size:15px;line-height:1.6;">
                ${input.content}
              </td>
            </tr>
            <tr>
              <td style="padding:16px 24px;border-top:1px solid #e4e4e7;color:#71717a;font-size:12px;">
                Album Approve · Keep private links and account codes confidential.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
