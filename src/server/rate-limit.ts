import { headers } from "next/headers";
import { isCloud } from "./workspace";
import { hmacDigest } from "./security";

export async function permit(action: "account" | "unlock" | "review") {
  if (!isCloud()) return true;
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext();
  const binding = (
    env as unknown as {
      PROOF_LIMIT: {
        limit(input: { key: string }): Promise<{ success: boolean }>;
      };
    }
  ).PROOF_LIMIT;
  const ip = (await headers()).get("cf-connecting-ip") || "local";
  return (await binding.limit({ key: hmacDigest(action + ":" + ip) })).success;
}
