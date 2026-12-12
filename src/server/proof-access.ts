import { cookies } from "next/headers";
import { hmacDigest, hashShareToken, isSafeEqual } from "@/server/security";

function proofAccessCookieName(token: string) {
  return `proofalbum_proof_${hmacDigest(`proof-cookie:${token}`).slice(0, 20)}`;
}

const lifetime = 60 * 60 * 24 * 14;
function proofAccessValue(token: string, expires: string) {
  return (
    expires +
    "." +
    hmacDigest(`proof-access:${hashShareToken(token)}:${expires}`)
  );
}

export async function hasProofAccess(token: string) {
  const cookieStore = await cookies();
  const value = cookieStore.get(proofAccessCookieName(token))?.value;

  if (!value) {
    return false;
  }

  const expires = value.split(".")[0];
  return (
    /^\d+$/.test(expires) &&
    Number(expires) > Date.now() &&
    isSafeEqual(value, proofAccessValue(token, expires))
  );
}

export async function grantProofAccess(token: string) {
  const cookieStore = await cookies();
  cookieStore.set(
    proofAccessCookieName(token),
    proofAccessValue(token, String(Date.now() + lifetime * 1000)),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/proof",
      maxAge: lifetime,
    },
  );
}
