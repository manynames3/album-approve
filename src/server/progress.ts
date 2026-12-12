import { cookies } from "next/headers";
import { hmacDigest, isSafeEqual } from "./security";

function name(token: string) {
  return "proof_seen_" + hmacDigest("seen:" + token).slice(0, 20);
}
function signature(token: string, revision: string, value: string) {
  return hmacDigest(JSON.stringify(["reviewed", token, revision, value]));
}

// Ordered bits keep long albums small. The revision includes spread order and file keys.
export function unpack(
  token: string,
  revision: string,
  ids: string[],
  cookie?: string,
) {
  const [value, mac] = cookie?.split(".") ?? [];
  if (!value || !mac || !isSafeEqual(mac, signature(token, revision, value)))
    return [];
  const bits = Buffer.from(value, "base64url");
  return ids.filter((_, i) => bits[i >> 3] & (1 << (i % 8)));
}
export function pack(
  token: string,
  revision: string,
  ids: string[],
  seen: string[],
) {
  const bits = Buffer.alloc(Math.ceil(ids.length / 8));
  ids.forEach((id, i) => {
    if (seen.includes(id)) bits[i >> 3] |= 1 << (i % 8);
  });
  const value = bits.toString("base64url");
  return value + "." + signature(token, revision, value);
}
export async function progress(
  token: string,
  revision: string,
  ids: string[],
  mark?: string,
) {
  const jar = await cookies();
  const seen = unpack(token, revision, ids, jar.get(name(token))?.value);
  if (mark && ids.includes(mark) && !seen.includes(mark)) {
    seen.push(mark);
    jar.set(name(token), pack(token, revision, ids, seen), {
      httpOnly: true,
      sameSite: "lax",
      path: "/proof",
      secure: process.env.NODE_ENV === "production",
      maxAge: 14 * 86400,
    });
  }
  return seen;
}
