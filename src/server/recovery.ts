import { accountId } from "./store";
import { loadWorkspace, writeWorkspace } from "./workspace";
import {
  createShareToken,
  hashPassword,
  verifyPassword,
  hmacDigest,
  isSafeEqual,
  nowIso,
} from "./security";
import { deliver, emailEnabled } from "./email";

const ttl = 15 * 60 * 1000;
const digest = (id: string, purpose: string, code: string) =>
  hmacDigest("account-code:" + id + ":" + purpose + ":" + code.trim());

export async function generateBackupCode(id: string, password: string) {
  const data = await loadWorkspace(id);
  if (!data?.credential || !verifyPassword(password, data.credential))
    return null;
  const code = createShareToken();
  data.recoveryDigest = digest(id, "backup", code);
  await writeWorkspace(data);
  return code;
}

export async function sendAccountCode(
  email: string,
  purpose: "verify" | "reset",
) {
  if (!emailEnabled()) return false;
  const id = accountId(email);
  const data = await loadWorkspace(id);
  if (
    !data?.credential ||
    Boolean(data.users[0].emailVerifiedAt) !== (purpose === "reset")
  )
    return false;
  if (
    data.emailChallenge &&
    data.emailChallenge.expires > Date.now() + ttl - 60000
  )
    return false;
  const code = createShareToken();
  data.emailChallenge = {
    purpose,
    digest: digest(id, purpose, code),
    expires: Date.now() + ttl,
  };
  await writeWorkspace(data);
  const subject =
    purpose === "verify"
      ? "Verify your Album Approve email"
      : "Reset your Album Approve password";
  return deliver(
    data.users[0].email,
    subject,
    "<p>" +
      subject +
      "</p><p>Enter this code in Album Approve within 15 minutes:</p><p><strong>" +
      code +
      "</strong></p><p>If you did not request this, ignore this email. Never share this code.</p>",
  );
}

export async function verifyEmail(id: string, code: string) {
  const data = await loadWorkspace(id);
  const check = data?.emailChallenge;
  if (
    !data ||
    check?.purpose !== "verify" ||
    check.expires <= Date.now() ||
    !isSafeEqual(check.digest, digest(id, "verify", code))
  )
    return false;
  data.users[0].emailVerifiedAt = nowIso();
  delete data.emailChallenge;
  await writeWorkspace(data);
  return true;
}

export async function resetPassword(
  email: string,
  code: string,
  password: string,
) {
  if (password.length < 12 || password.length > 128 || code.length > 64)
    return false;
  const id = accountId(email);
  const data = await loadWorkspace(id);
  if (!data?.credential) return false;
  const check = data.emailChallenge;
  const byEmail =
    data.users[0].emailVerifiedAt &&
    check?.purpose === "reset" &&
    check.expires > Date.now() &&
    isSafeEqual(check.digest, digest(id, "reset", code));
  if (
    !byEmail &&
    (!data.recoveryDigest ||
      !isSafeEqual(data.recoveryDigest, digest(id, "backup", code)))
  )
    return false;
  data.credential = hashPassword(password);
  data.users[0].sessionVersion = (data.users[0].sessionVersion ?? 0) + 1;
  delete data.recoveryDigest;
  delete data.emailChallenge;
  await writeWorkspace(data);
  return true;
}
