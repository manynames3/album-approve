import { it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  generateBackupCode,
  resetPassword,
  sendAccountCode,
  verifyEmail,
} from "./recovery";
import { registerStudio, authenticateStudio } from "./store";
import { loadWorkspace } from "./workspace";
import { hmacDigest } from "./security";
import { createSessionValue, verifySessionValue } from "./auth";

const email = vi.hoisted(() => vi.fn());
vi.mock("./email", () => ({ emailEnabled: () => true, deliver: email }));
const password = "test password, only for fixtures";
const replacement = "another test password";
beforeEach(() => {
  vi.stubEnv("PROOFALBUM_STORAGE", "memory");
  email.mockReset().mockResolvedValue(true);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

it("requires the password, rotates backup codes and invalidates all old sessions", async () => {
  const addr = "codes@example.test";
  const id = await registerStudio("Studio", addr, password);
  const old = createSessionValue(id);
  expect(await generateBackupCode(id, replacement)).toBeNull();
  const first = await generateBackupCode(id, password);
  const second = await generateBackupCode(id, password);
  expect(JSON.stringify(await loadWorkspace(id))).not.toContain(second);
  expect(await resetPassword(addr, first!, replacement)).toBe(false);
  expect(await resetPassword(addr, second!, replacement)).toBe(true);
  expect(await resetPassword(addr, second!, password)).toBe(false);
  expect(await authenticateStudio(addr, password)).toBeNull();
  expect(await authenticateStudio(addr, replacement)).toEqual({
    id,
    version: 1,
  });
  expect(
    verifySessionValue(old, (await loadWorkspace(id))!.users[0].sessionVersion),
  ).toBeNull();
});

it("requires mailbox verification, enforces purpose, expiry and single use", async () => {
  vi.useFakeTimers();
  const addr = "verify@example.test";
  const id = await registerStudio("Studio", addr, password);
  const code = () => email.mock.lastCall![2].match(/<strong>([^<]+)/)[1];
  expect(await sendAccountCode(addr, "reset")).toBe(false);
  expect(await sendAccountCode(addr, "verify")).toBe(true);
  expect(await resetPassword(addr, code(), replacement)).toBe(false);
  expect(await verifyEmail(id, code())).toBe(true);
  expect(await verifyEmail(id, code())).toBe(false);
  expect(await sendAccountCode(addr, "reset")).toBe(true);
  expect(await sendAccountCode(addr, "reset")).toBe(false);
  vi.advanceTimersByTime(16 * 60 * 1000);
  expect(await resetPassword(addr, code(), replacement)).toBe(false);
  email.mockResolvedValueOnce(false);
  expect(await sendAccountCode(addr, "reset")).toBe(false);
  vi.advanceTimersByTime(61000);
  expect(await sendAccountCode(addr, "reset")).toBe(true);
  const token = code();
  expect(await resetPassword(addr, token, replacement)).toBe(true);
  expect(await resetPassword(addr, token, password)).toBe(false);
});

it("accepts signed beta sessions only until reset or expiry", () => {
  const payload = "user_demo." + Math.floor(Date.now() / 1000 + 120);
  const legacy = payload + "." + hmacDigest("session:" + payload);
  expect(verifySessionValue(legacy, 0)).toBe("user_demo");
  expect(verifySessionValue(legacy, 1)).toBeNull();
  expect(verifySessionValue(legacy + "x", 0)).toBeNull();
  vi.useFakeTimers();
  vi.advanceTimersByTime(121000);
  expect(verifySessionValue(legacy, 0)).toBeNull();
});
