// Read-only R2 export. Restore is intentionally restricted to a new local directory.
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
} from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

const [operation, folder, destination] = process.argv.slice(2);
const keyPath = process.env.ALBUM_BACKUP_KEY;
assert(keyPath && folder, "Specify ALBUM_BACKUP_KEY and a snapshot directory");
const key = readFileSync(keyPath);
assert.equal(key.length, 32, "Use an independent 32-byte random binary key");
const save = (file, bytes) =>
  writeFileSync(file, bytes, { flag: "wx", mode: 0o600 });
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const make = (path) => mkdirSync(path, { mode: 0o700 });
function seal(name, body) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(name));
  const ciphertext = Buffer.concat([cipher.update(body), cipher.final()]);
  save(
    join(folder, name),
    Buffer.concat([iv, cipher.getAuthTag(), ciphertext]),
  );
}
function open(name) {
  const bytes = readFileSync(join(folder, name));
  const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
  decipher.setAAD(Buffer.from(name));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
}
function remote(path) {
  return execFileSync(
    resolve("node_modules/.bin/wrangler"),
    [
      "r2",
      "object",
      "get",
      "album-approve-private/" + path,
      "--remote",
      "--pipe",
    ],
    { maxBuffer: 32 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] },
  );
}
function files(data, owner) {
  assert(
    /^user_[a-f0-9]{32}$/.test(owner) &&
      data.users.length === 1 &&
      data.users[0].id === owner,
    "Wrong workspace",
  );
  const paths = new Set(
    data.spreads
      .flatMap((s) => [s.storageKey, s.thumbnailKey, s.sourceKey])
      .filter(Boolean),
  );
  for (const path of paths)
    assert(
      path.startsWith(owner.replace("user_", "studio_") + "/") &&
        /^[a-zA-Z0-9_/.\-]+$/.test(path) &&
        !path.includes(".."),
      "Invalid asset path",
    );
  return paths;
}

if (operation === "export") {
  const email = process.env.ALBUM_STUDIO_EMAIL;
  assert(
    email && process.env.PROOFALBUM_SECRET,
    "Missing studio email or signing secret",
  );
  const owner =
    "user_" +
    createHmac("sha256", process.env.PROOFALBUM_SECRET)
      .update("account:" + email.trim().toLowerCase())
      .digest("hex")
      .slice(0, 32);
  const path = "studios/" + owner + ".json";
  const raw = remote(path);
  const data = JSON.parse(raw);
  const manifest = { schema: 1, owner, data, assets: {} };
  make(folder);
  for (const asset of files(data, owner)) {
    const bytes = remote("assets/" + asset);
    assert(bytes.length > 0);
    const digest = hash(bytes);
    if (!Object.values(manifest.assets).includes(digest)) seal(digest, bytes);
    manifest.assets[asset] = digest;
  }
  assert(
    hash(remote(path)) === hash(raw),
    "Studio changed during export. Retry into a new folder.",
  );
  seal("manifest", Buffer.from(JSON.stringify(manifest)));
  console.log(
    "Encrypted snapshot complete:",
    Object.keys(manifest.assets).length,
    "assets",
  );
} else if (operation === "restore" && destination) {
  const { schema, owner, data, assets } = JSON.parse(open("manifest"));
  assert.equal(schema, 1);
  const paths = files(data, owner);
  make(destination);
  for (const asset of paths) {
    const digest = assets[asset];
    assert(/^[a-f0-9]{64}$/.test(digest));
    const bytes = open(digest);
    assert.equal(hash(bytes), digest);
    const path = join(destination, "uploads", asset);
    mkdirSync(join(path, ".."), { recursive: true, mode: 0o700 });
    save(path, bytes);
    assert.equal(hash(readFileSync(path)), digest);
  }
  // Credentials remain hashed. Do not revive sessions, recovery codes or client links.
  data.shareLinks = [];
  delete data.emailChallenge;
  delete data.recoveryDigest;
  data.users[0].sessionVersion = (data.users[0].sessionVersion ?? 0) + 1;
  save(join(destination, owner + ".json"), JSON.stringify(data));
  console.log(
    "Restored and checked",
    paths.size,
    "assets,",
    data.albumVersions.length,
    "versions,",
    data.comments.length,
    "comments,",
    data.approvals.length,
    "decisions",
  );
} else
  throw new Error("Expected export SNAPSHOT or restore SNAPSHOT NEW_DIRECTORY");
