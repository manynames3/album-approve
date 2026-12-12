import { it, expect, vi } from "vitest";
import { pack, unpack } from "./progress";
import { reminderDue, runReminders } from "./reminders";
import { hmacDigest, hashShareToken } from "./security";
import type { ProofAlbumData } from "./types";

it("binds reviewed spreads to the exact link and revision", () => {
  const ids = Array.from({ length: 50 }, (_, i) => "spread-" + i);
  const seen = [ids[0], ids[9], ids[49]];
  const signed = pack("one", "v1", ids, seen);
  expect(unpack("one", "v1", ids, signed)).toEqual(seen);
  expect(unpack("other", "v1", ids, signed)).toEqual([]);
  expect(unpack("one", "v2", ids, signed)).toEqual([]);
  expect(unpack("one", "v1", ids, "x" + signed)).toEqual([]);
});

it("sends one opted-in reminder with the right link, skipping inactive proofs and no provider", async () => {
  const secret = "isolated-test-only-secret-".repeat(2);
  vi.stubEnv("PROOFALBUM_SECRET", secret);
  try {
    const owner = "user_" + "f".repeat(32),
      key = "studios/" + owner + ".json";
    const token = owner + "." + hmacDigest("follow-up:share").slice(0, 32);
    const link = {
      id: "share",
      projectId: "p",
      albumVersionId: "v",
      createdAt: "2026-01-01",
      reminderAt: "2026-01-04",
      tokenHash: hashShareToken(token),
    };
    const createdAt = link.createdAt;
    const data: ProofAlbumData = {
      studioMembers: [],
      spreads: [],
      subscriptions: [],
      emailEvents: [],
      users: [
        {
          id: owner,
          name: "Owner",
          email: "owner@example.test",
          createdAt,
          emailVerifiedAt: "verified",
        },
      ],
      projects: [
        {
          id: "p",
          createdAt,
          title: "Album",
          studioId: "s",
          clientId: "c",
          status: "active",
        },
      ],
      studios: [
        {
          id: "s",
          createdAt,
          slug: "studio",
          ownerUserId: owner,
          name: "Studio",
        },
      ],
      clients: [
        {
          id: "c",
          createdAt,
          name: "Client",
          studioId: "s",
          email: "client@example.test",
        },
      ],
      albumVersions: [
        {
          id: "v",
          versionNumber: 1,
          createdAt,
          projectId: "p",
          status: "shared",
        },
      ],
      shareLinks: [link],
      comments: [],
      approvals: [],
    };
    const now = Date.now();
    expect(reminderDue(data, link, Date.parse("2026-01-02"))).toBe(false);
    expect(reminderDue(data, { ...link, expiresAt: "2026-01-05" }, now)).toBe(
      false,
    );
    expect(
      reminderDue(
        {
          ...data,
          comments: [
            {
              albumVersionId: "v",
              createdAt: "2026-01-02",
            } as ProofAlbumData["comments"][number],
          ],
        },
        link,
        now,
      ),
    ).toBe(false);
    expect(
      reminderDue(
        {
          ...data,
          albumVersions: [{ ...data.albumVersions[0], status: "approved" }],
        },
        link,
        now,
      ),
    ).toBe(false);
    let body = JSON.stringify(data);
    const bucket = {
      list: vi.fn(async () => ({ objects: [{ key }], truncated: false })),
      get: async () => ({ etag: "1", text: async () => body }),
      put: async (_k: string, b: string) => {
        body = b;
        return true;
      },
    };
    const env = {
      PROOFALBUM_SECRET: secret,
      APP_URL: "https://example.test",
      ALBUMS: bucket,
      EMAIL_FROM: "studio@example.test",
    };
    const send = vi.fn<typeof fetch>(async () => Response.json({ id: "accepted" }));
    await runReminders(env, send);
    expect(bucket.list).not.toHaveBeenCalled();
    const enabled = { ...env, RESEND_API_KEY: "mock" };
    await runReminders(enabled, send);
    await runReminders(enabled, send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]?.body).toContain(token);
    expect(body).not.toContain(token);
    expect(JSON.parse(body).shareLinks[0].remindedAt).toBeTruthy();
  } finally {
    vi.unstubAllEnvs();
  }
});
