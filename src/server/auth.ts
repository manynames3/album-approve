import { cookies } from "next/headers";
import { hmacDigest, isSafeEqual } from "@/server/security";
import { getUser } from "@/server/store";

export const SESSION_COOKIE = "proofalbum_session";

const lifetime = 60 * 60 * 24 * 7;
export function createSessionValue(userId: string) {
  const payload = userId + "." + (Math.floor(Date.now() / 1000) + lifetime);
  return payload + "." + hmacDigest("session:" + payload);
}
export function verifySessionValue(value?: string) {
  const [id, expiry, signature, extra] = (value || "").split(".");
  if (
    !id ||
    !signature ||
    extra !== undefined ||
    !/^\d+$/.test(expiry) ||
    Number(expiry) <= Date.now() / 1000
  )
    return null;
  return isSafeEqual(signature, hmacDigest("session:" + id + "." + expiry))
    ? id
    : null;
}

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const userId = verifySessionValue(cookieStore.get(SESSION_COOKIE)?.value);

  if (!userId) {
    return null;
  }

  return getUser(userId);
}

export async function setSession(userId: string) {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, createSessionValue(userId), {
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
