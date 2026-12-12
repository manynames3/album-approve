import { createHmac } from "node:crypto";
import type { ProofAlbumData, ShareLink } from "./types";

type Bucket = {
  list(options: {
    prefix: string;
    cursor?: string;
    limit: number;
  }): Promise<{
    objects: { key: string }[];
    truncated: boolean;
    cursor?: string;
  }>;
  get(key: string): Promise<{ etag: string; text(): Promise<string> } | null>;
  put(
    key: string,
    value: string,
    options: { onlyIf: { etagMatches: string } },
  ): Promise<unknown>;
};
type Env = {
  ALBUMS: Bucket;
  PROOFALBUM_SECRET: string;
  APP_URL: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
};
export function reminderDue(
  data: ProofAlbumData,
  link: ShareLink,
  now: number,
) {
  if (
    !link.reminderAt ||
    link.reminderClaimedAt ||
    link.remindedAt ||
    !(Date.parse(link.reminderAt) <= now) ||
    (link.expiresAt && !(Date.parse(link.expiresAt) > now))
  )
    return false;
  const version = data.albumVersions.find(
    (v) => v.id === link.albumVersionId && v.projectId === link.projectId,
  );
  return (
    version?.status === "shared" &&
    !version.approvedAt &&
    !data.shareLinks.some(
      (l) => l.albumVersionId === version.id && l.createdAt > link.createdAt,
    ) &&
    !data.comments.some(
      (c) => c.albumVersionId === version.id && c.createdAt >= link.createdAt,
    ) &&
    !data.approvals.some((a) => a.albumVersionId === version.id)
  );
}

// No access URL is stored. Only opted-in links use this derivation.
export async function runReminders(env: Env, send: typeof fetch = fetch) {
  if (
    !env.RESEND_API_KEY ||
    !env.EMAIL_FROM ||
    !env.APP_URL?.startsWith("https://") ||
    !(env.PROOFALBUM_SECRET?.length >= 32)
  )
    return;
  const digest = (s: string) =>
    createHmac("sha256", env.PROOFALBUM_SECRET).update(s).digest("hex");
  let cursor: string | undefined;
  do {
    const page = await env.ALBUMS.list({
      prefix: "studios/user_",
      limit: 100,
      cursor,
    });
    for (const { key } of page.objects) {
      const owner = /^studios\/(user_[a-f0-9]{32})\.json$/.exec(key)?.[1];
      if (!owner) continue;
      const obj = await env.ALBUMS.get(key);
      if (!obj) continue;
      const data = JSON.parse(await obj.text()) as ProofAlbumData;
      if (!data.users.some((u) => u.id === owner && u.emailVerifiedAt))
        continue;
      // At most one reminder per studio per tick. Claim before delivery; never
      // replay an ambiguous provider response or overwrite concurrent studio edits.
      for (const link of data.shareLinks) {
        if (!reminderDue(data, link, Date.now())) continue;
        const project = data.projects.find(
          (p) => p.id === link.projectId && p.status === "active",
        );
        const studio = data.studios.find(
          (s) => s.id === project?.studioId && s.ownerUserId === owner,
        );
        const client = data.clients.find(
          (c) => c.id === project?.clientId && c.studioId === studio?.id,
        );
        if (!studio || !project || !client) continue;
        const token = owner + "." + digest("follow-up:" + link.id).slice(0, 32);
        if (digest("share:" + token) !== link.tokenHash) continue;
        link.reminderClaimedAt = new Date().toISOString();
        if (
          !(await env.ALBUMS.put(key, JSON.stringify(data), {
            onlyIf: { etagMatches: obj.etag },
          }))
        )
          break;
        const result = await send("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + env.RESEND_API_KEY,
            "Content-Type": "application/json",
            "Idempotency-Key": "review-" + link.id,
          },
          body: JSON.stringify({
            from: env.EMAIL_FROM,
            to: client.email,
            subject: "Reminder: your album is ready for review",
            text:
              studio.name +
              " is waiting for your feedback on " +
              project.title +
              ".\n\nReview the album: " +
              env.APP_URL +
              "/proof/" +
              token +
              "\n\nKeep this link private.",
          }),
        });
        if (result.ok && ((await result.json()) as { id?: string }).id) {
          const updated = await env.ALBUMS.get(key);
          if (!updated) break;
          const latest = JSON.parse(await updated.text()) as ProofAlbumData;
          const match = latest.shareLinks.find((l) => l.id === link.id);
          if (match) {
            match.remindedAt = new Date().toISOString();
            await env.ALBUMS.put(key, JSON.stringify(latest), {
              onlyIf: { etagMatches: updated.etag },
            });
          }
        } else console.warn("Reminder not accepted");
        break;
      }
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
}
