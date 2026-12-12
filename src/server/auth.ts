import { cookies } from "next/headers";
import { hmacDigest, isSafeEqual } from "@/server/security";
import { getUser } from "@/server/store";

export const SESSION_COOKIE = "proofalbum_session";

const lifetime = 60 * 60 * 24 * 7;
export function createSessionValue(userId: string, version = 0) {
  const payload =
    userId + "." + (Math.floor(Date.now() / 1000) + lifetime) + "." + version;
  return payload + "." + hmacDigest("session:" + payload);
}
export function verifySessionValue(value?: string, version = 0) {
  const parts = (value || "").split(".");
  if (parts.length !== 3 && parts.length !== 4) return null;
  const signature = parts.pop();
  // Pre-recovery cookies are only valid before the first password reset.
  const [id, expiry, epoch = "0"] = parts;
  if (
    !id ||
    !signature ||
    epoch !== String(version) ||
    !Number.isSafeInteger(version) ||
    version < 0 ||
    !/^\d+$/.test(expiry) ||
    Number(expiry) <= Date.now() / 1000
  )
    return null;
  return isSafeEqual(signature, hmacDigest("session:" + parts.join(".")))
    ? id
    : null;
}

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const cookie = cookieStore.get(SESSION_COOKIE)?.value;
  const fields = cookie?.split(".");
  const version = fields?.length === 3 ? 0 : Number(fields?.[2]);
  const userId = verifySessionValue(cookie, version);
  if (!userId) return null;
  const user = await getUser(userId);
  return user && (user.sessionVersion ?? 0) === version ? user : null;
}

export async function setSession(userId: string, version = 0) {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, createSessionValue(userId, version), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: lifetime,
  });
}

export async function clearSession() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}
