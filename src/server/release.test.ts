import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, it, expect, vi } from "vitest";
import { readStoredAsset } from "./storage";
import { createSessionValue, verifySessionValue } from "./auth";
import { loadWorkspace, writeWorkspace, SaveConflict } from "./workspace";
import {
  revokeShareLink,
  registerStudio,
  authenticateStudio,
  createProject,
  getProjectDetail,
  getDashboardData,
  createShareLink,
  uploadSpreads,
  replaceSpread,
  reorderSpread,
  deleteSpread,
  submitDecisionByToken,
  addCommentByToken,
  getProofByToken,
  archiveProject,
  createAlbumVersion,
} from "./store";

let dir: string;
const user = "owner@example.test";
const password = "test-passphrase-for-studio";
const client = {
  clientName: "Test Client",
  clientEmail: "client@example.test",
};
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "album-test-"));
  vi.stubEnv("PROOFALBUM_DATA_DIR", dir);
  vi.stubEnv("PROOFALBUM_STORAGE", "local");
  vi.stubEnv("PROOFALBUM_SECRET", "unit-test-only");
});
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

it("separates studio accounts, normalizes sign-in and expires signed sessions", async () => {
  const owner = await registerStudio("Studio", user, password);
  expect(await authenticateStudio(user.toUpperCase(), password)).toEqual({
    id: owner,
    version: 0,
  });
  expect(await authenticateStudio(user, "another password")).toBeNull();
  await expect(registerStudio("Other name", user, password)).rejects.toThrow(
    SaveConflict,
  );
  const other = await registerStudio("Second", "other@example.test", password);
  const { project } = await createProject(owner, {
    ...client,
    title: "Private album",
  });
  expect((await getDashboardData(other)).projects).toHaveLength(0);
  await expect(getProjectDetail(other, project.id)).rejects.toThrow();
  await expect(
    createProject(owner, { ...client, title: "Second album" }),
  ).rejects.toThrow();
  const session = createSessionValue(owner);
  expect(verifySessionValue(session)).toBe(owner);
  expect(verifySessionValue(session.replace(owner, other))).toBeNull();
  vi.useFakeTimers();
  vi.advanceTimersByTime(8 * 86400000);
  expect(verifySessionValue(session)).toBeNull();
});

it(
  "rejects stale decisions, locks approved files and opens a separate revision",
  { timeout: 15000 },
  async () => {
    const owner = await registerStudio("Studio", user, password);
    const { project, version } = await createProject(owner, {
      ...client,
      title: "Wedding",
    });
    const album = { projectId: project.id, albumVersionId: version.id };
    await expect(createShareLink(owner, album)).rejects.toThrow();
    const file = new File(
      [
        Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jOa0AAAAASUVORK5CYII=",
          "base64",
        ),
      ],
      "one.png",
      { type: "image/png" },
    );
    await uploadSpreads(owner, { ...album, files: [file] });
    const { token } = await createShareLink(owner, { ...album, password });
    expect(await getProofByToken(token)).toBeNull();
    const before = (await getProofByToken(token, password))!;
    const target = { ...album, spreadId: before.spreads[0].id };
    await replaceSpread(owner, { ...target, file });
    const decision = {
      token,
      password,
      ...client,
      decision: "approved" as const,
      confirmed: true,
      revision: before.revision,
    };
    await expect(submitDecisionByToken(decision)).rejects.toThrow(SaveConflict);
    await expect(
      addCommentByToken({
        ...decision,
        authorName: "Tester",
        authorEmail: user,
        body: "Outdated",
        spreadId: target.spreadId,
      }),
    ).rejects.toThrow();
    const current = (await getProofByToken(token, password))!;
    expect(current.revision).not.toBe(before.revision);
    decision.revision = current.revision;
    await expect(
      submitDecisionByToken({ ...decision, confirmed: false }),
    ).rejects.toThrow();
    await expect(submitDecisionByToken(decision)).rejects.toThrow(SaveConflict);
    const note = {
      ...decision,
      spreadId: target.spreadId,
      authorName: "Guest",
      authorEmail: user,
      body: "Keep this one",
    };
    const parent = await addCommentByToken(note);
    const stale = (await getProofByToken(token, password))!;
    await addCommentByToken({
      ...note,
      parentId: parent.id,
      body: "Second thought",
    });
    const answered = (await getProofByToken(token, password))!;
    expect(answered.openDigest).not.toBe(stale.openDigest);
    await expect(
      submitDecisionByToken({
        ...decision,
        reviewed: [target.spreadId],
        acceptedDigest: stale.openDigest,
      }),
    ).rejects.toThrow(SaveConflict);
    const receipt = await submitDecisionByToken({
      acceptedDigest: answered.openDigest,
      ...decision,
      reviewed: [target.spreadId],
    });
    expect((await getProofByToken(token, password))?.receipt?.id).toBe(
      receipt.id,
    );
    await expect(submitDecisionByToken(decision)).rejects.toThrow(SaveConflict);
    await expect(deleteSpread(owner, target)).rejects.toThrow();
    await expect(
      reorderSpread(owner, { ...target, direction: "down" }),
    ).rejects.toThrow();
    await expect(replaceSpread(owner, { ...target, file })).rejects.toThrow();
    await expect(
      uploadSpreads(owner, { ...album, files: [file] }),
    ).rejects.toThrow();
    const { token: second, link } = await createShareLink(owner, album);
    expect((await getProofByToken(second))?.version.status).toBe("approved");
    const copy = await createAlbumVersion(owner, project.id);
    const { token: next } = await createShareLink(owner, {
      ...album,
      albumVersionId: copy.id,
    });
    const draft = (await getProofByToken(next))!;
    expect(draft.spreads[0].id).not.toBe(target.spreadId);
    expect(draft.spreads[0].storageKey).toBe(current.spreads[0].storageKey);
    expect(draft.receipt).toBeUndefined();
    expect(draft.comparison).toBeUndefined();
    const share = await createShareLink(owner, {
      ...album,
      albumVersionId: copy.id,
      compare: true,
    });
    await replaceSpread(owner, {
      ...album,
      albumVersionId: copy.id,
      spreadId: draft.spreads[0].id,
      file,
    });
    expect(
      (await getProofByToken(share.token))?.comparison?.entries[0],
    ).toMatchObject({
      changed: true,
      previousNumber: 1,
      before: expect.any(String),
    });
    expect((await getProofByToken(next))?.comparison).toBeUndefined();
    await createAlbumVersion(owner, project.id);
    expect(await getProofByToken(next)).toBeNull();
    await expect(
      createShareLink(owner, { ...album, albumVersionId: copy.id }),
    ).rejects.toThrow();
    await deleteSpread(owner, {
      ...album,
      albumVersionId: copy.id,
      spreadId: draft.spreads[0].id,
    });
    expect((await readStoredAsset(current.spreads[0].storageKey)).size).toBe(
      file.size,
    );
    await revokeShareLink(owner, project.id, link.id);
    expect(await getProofByToken(second)).toBeNull();
    expect((await getProofByToken(token, password))?.receipt?.id).toBe(
      receipt.id,
    );
    await archiveProject(owner, project.id);
    expect(await getProofByToken(next)).toBeNull();
    expect(await getProofByToken(second)).toBeNull();
  },
);

it("does not lose a concurrent save", async () => {
  const owner = await registerStudio("Studio", user, password);
  const edits = await Promise.all([loadWorkspace(owner), loadWorkspace(owner)]);
  const results = await Promise.allSettled(
    edits.map((data, i) => {
      data!.studios[0].name = "Edit " + i;
      return writeWorkspace(data!);
    }),
  );
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(results.find((r) => r.status === "rejected")?.reason).toBeInstanceOf(
    SaveConflict,
  );
});
