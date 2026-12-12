import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeEach, afterEach, describe, expect, it } from "vitest";
import {
  DEMO_SHARE_TOKEN,
  DEMO_USER_ID,
  addCommentByToken,
  exportProjectCommentsCsv,
  getProofByToken,
  readData,
  resetDemoData,
  replaceSpread,
  submitDecisionByToken,
} from "@/server/store";
import { signedAssetUrl, verifyAssetSignature } from "@/server/storage";

let tempDir: string;

beforeEach(async () => {
  tempDir = await mkdtemp(path.join(os.tmpdir(), "proofalbum-"));
  process.env.PROOFALBUM_DATA_DIR = tempDir;
  process.env.PROOFALBUM_DATA_FILE = path.join(tempDir, "proofalbum-demo.json");
  process.env.PROOFALBUM_SECRET = "test-secret";
  await resetDemoData();
});

afterEach(async () => {
  await rm(tempDir, { recursive: true, force: true });
  delete process.env.PROOFALBUM_DATA_DIR;
  delete process.env.PROOFALBUM_DATA_FILE;
});

describe("ProofAlbum demo store", () => {
  it("scopes proof access by hashed token", async () => {
    await expect(getProofByToken("wrong-token")).resolves.toBeNull();

    const proof = await getProofByToken(DEMO_SHARE_TOKEN);

    expect(proof?.project.id).toBe("project_harper_album");
    expect(proof?.spreads).toHaveLength(4);
    expect(proof?.spreads[0].signedUrl).toBe("/demo/maya-liam/opening.webp");
    expect(proof?.spreads[0].thumbnailUrl).toBe(
      "/demo/maya-liam/opening-thumb.webp",
    );
  });

  it("rejects comments for spreads outside the proof link", async () => {
    await expect(
      addCommentByToken({
        revision: (await getProofByToken(DEMO_SHARE_TOKEN))!.revision,
        token: DEMO_SHARE_TOKEN,
        spreadId: "spread_that_is_not_in_this_version",
        authorName: "Maya Harper",
        authorEmail: "maya@example.com",
        body: "Try to attach to a foreign spread.",
      }),
    ).rejects.toThrow("Spread is not part of this proofing link.");
  });

  it("records comments and approval decisions on the album version", async () => {
    const comment = await addCommentByToken({
      revision: (await getProofByToken(DEMO_SHARE_TOKEN))!.revision,
      token: DEMO_SHARE_TOKEN,
      spreadId: "spread_cover",
      authorName: "Maya Harper",
      authorEmail: "maya@example.com",
      body: "Cover is ready.",
    });
    const active = (await getProofByToken(DEMO_SHARE_TOKEN))!;
    const approval = await submitDecisionByToken({
      reviewed: active.spreads.map((s) => s.id),
      acceptedDigest: active.openDigest,
      token: DEMO_SHARE_TOKEN,
      clientName: "Maya Harper",
      clientEmail: "maya@example.com",
      decision: "approved",
      confirmed: true,
      revision: (await getProofByToken(DEMO_SHARE_TOKEN))!.revision,
    });
    const data = await readData();
    const version = data.albumVersions.find(
      (item) => item.id === "version_harper_v1",
    );

    expect(comment.id).toMatch(/^comment_/);
    expect(approval.decision).toBe("approved");
    expect(version?.status).toBe("approved");
    expect(version?.approvedAt).toBeDefined();
  });

  it("exports project comments as CSV for authorized studio users", async () => {
    const csv = await exportProjectCommentsCsv(
      DEMO_USER_ID,
      "project_harper_album",
    );

    expect(csv).toContain('"version","spread","author_name"');
    expect(csv).toContain("02-ceremony.webp");
  });

  it("requires valid signed asset URLs", () => {
    const url = new URL(
      signedAssetUrl("demo/harper/cover.svg"),
      "http://localhost",
    );

    expect(
      verifyAssetSignature(
        "demo/harper/cover.svg",
        url.searchParams.get("expires"),
        url.searchParams.get("signature"),
      ),
    ).toBe(true);
    expect(
      verifyAssetSignature(
        "demo/harper/ceremony.svg",
        url.searchParams.get("expires"),
        url.searchParams.get("signature"),
      ),
    ).toBe(false);
  });
  it("keeps a replacement of a public sample private and persists its dimensions", async () => {
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jOa0AAAAASUVORK5CYII=",
      "base64",
    );
    const file = new File([png], "replacement.png", { type: "image/png" });
    await replaceSpread(DEMO_USER_ID, {
      projectId: "project_harper_album",
      albumVersionId: "version_harper_v1",
      spreadId: "spread_cover",
      file,
    });
    const proof = await getProofByToken(DEMO_SHARE_TOKEN);
    expect(proof?.spreads[0].filename).toBe("replacement.png");
    expect(proof?.spreads[0].width).toBe(1);
    expect(proof?.spreads[0].height).toBe(1);
    expect(proof?.spreads[0].signedUrl).toMatch(/^\/api\/assets\//);
    const firstKey = proof?.spreads[0].storageKey;
    await replaceSpread(DEMO_USER_ID, {
      projectId: "project_harper_album",
      albumVersionId: "version_harper_v1",
      spreadId: "spread_cover",
      file,
    });
    const updated = await getProofByToken(DEMO_SHARE_TOKEN);
    expect(updated?.spreads[0].storageKey).not.toBe(firstKey);
    expect(updated?.spreads[0].signedUrl).not.toBe(proof?.spreads[0].signedUrl);
  });
});
