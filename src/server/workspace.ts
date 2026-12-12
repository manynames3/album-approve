import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import type { ProofAlbumData } from "./types";

export const DEMO_USER_ID = "user_demo";
export const isCloud = () => process.env.PROOFALBUM_STORAGE === "r2";

type Bucket = {
  get(
    key: string,
  ): Promise<{
    etag: string;
    arrayBuffer(): Promise<ArrayBuffer>;
    text(): Promise<string>;
  } | null>;
  put(
    key: string,
    body: string | Uint8Array,
    options?: { onlyIf: { etagMatches?: string; etagDoesNotMatch?: string } },
  ): Promise<unknown>;
  delete(key: string): Promise<void>;
};

export async function privateBucket() {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = getCloudflareContext();
  const bucket = (env as unknown as { ALBUMS?: Bucket }).ALBUMS;
  if (!bucket) throw new Error("Missing private ALBUMS binding");
  return bucket;
}

export class SaveConflict extends Error {
  constructor() {
    super(
      "This album changed in another window. Refresh and review it before saving again.",
    );
  }
}

// Keep the read revision out of serialized studio data and React props.
const snapshots = new WeakMap<
  ProofAlbumData,
  { owner: string; revision?: string }
>();
const cache = globalThis as typeof globalThis & {
  __albumWorkspaces?: Map<string, string>;
};
const memory = (cache.__albumWorkspaces ??= new Map<string, string>());
export function clearDemoWorkspace() {
  memory.delete(DEMO_USER_ID);
}
const digest = (body: string) =>
  createHash("sha256").update(body).digest("hex");
const localPath = (owner: string) =>
  path.join(
    (process.env.NODE_ENV === "test" && process.env.PROOFALBUM_DATA_DIR) ||
      path.join(process.cwd(), ".data"),
    owner === DEMO_USER_ID ? "proofalbum-demo.json" : owner + ".json",
  );

async function readLocal(file: string) {
  const { readFile } = await import("node:fs/promises");
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

function backend(owner: string) {
  if (/^sample_[a-f0-9]{32}$/.test(owner)) return "memory";
  if (owner !== DEMO_USER_ID && !/^user_[0-9a-f]{32}$/.test(owner))
    throw new Error("Invalid workspace");
  if (process.env.PROOFALBUM_STORAGE === "memory") return "memory";
  if (isCloud()) return owner === DEMO_USER_ID ? "memory" : "r2";
  if (
    process.env.PROOFALBUM_STORAGE &&
    process.env.PROOFALBUM_STORAGE !== "local"
  )
    throw new Error("Unknown storage mode");
  return "local";
}

export async function loadWorkspace(owner: string) {
  const mode = backend(owner);
  let body: string | undefined;
  let revision: string | undefined;
  if (mode === "r2") {
    const object = await (
      await privateBucket()
    ).get("studios/" + owner + ".json");
    body = await object?.text();
    revision = object?.etag;
  } else {
    body =
      mode === "memory" ? memory.get(owner) : await readLocal(localPath(owner));
    if (body !== undefined) revision = digest(body);
  }
  if (body === undefined) return null;
  const data = JSON.parse(body) as ProofAlbumData;
  if (data.users.length !== 1 || data.users[0].id !== owner)
    throw new Error("Workspace owner mismatch");
  snapshots.set(data, { owner, revision });
  return data;
}

export async function insertWorkspace(owner: string, data: ProofAlbumData) {
  snapshots.set(data, { owner });
  await writeWorkspace(data);
}

export async function writeWorkspace(data: ProofAlbumData) {
  const snapshot = snapshots.get(data);
  if (!snapshot || data.users[0]?.id !== snapshot.owner)
    throw new Error("Unknown workspace");
  const { owner, revision } = snapshot;
  const mode = backend(owner);
  const body = JSON.stringify(data);
  if (mode === "r2") {
    const bucket = await privateBucket();
    const saved = await bucket.put("studios/" + owner + ".json", body, {
      onlyIf: revision ? { etagMatches: revision } : { etagDoesNotMatch: "*" },
    });
    if (!saved) throw new SaveConflict();
  } else if (mode === "memory") {
    const current = memory.get(owner);
    if ((current === undefined ? undefined : digest(current)) !== revision)
      throw new SaveConflict();
    if (owner.startsWith("sample_")) {
      const samples = [...memory.keys()].filter((k) => k.startsWith("sample_"));
      if (!current && samples.length >= 64) memory.delete(samples[0]);
    }
    memory.set(owner, body);
  } else {
    const { mkdir, open, rename, unlink, writeFile } =
      await import("node:fs/promises");
    const file = localPath(owner);
    await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    const lock = await open(file + ".lock", "wx").catch((error) => {
      if (error.code === "EEXIST") throw new SaveConflict();
      throw error;
    });
    const tmp = file + "." + randomUUID();
    try {
      const current = await readLocal(file);
      if ((current === undefined ? undefined : digest(current)) !== revision)
        throw new SaveConflict();
      await writeFile(tmp, body, { mode: 0o600, flag: "wx" });
      await rename(tmp, file);
    } finally {
      await lock.close();
      await unlink(file + ".lock");
      await unlink(tmp).catch(() => {});
    }
  }
  snapshots.delete(data);
}
