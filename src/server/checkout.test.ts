import { expect, it, vi, afterEach } from "vitest";
import { POST } from "@/app/api/billing/checkout/route";
const mocks = vi.hoisted(() => ({
  checkout: vi.fn(),
  retrieve: vi.fn(),
  save: vi.fn(),
  load: vi.fn(),
  user: vi.fn(),
}));
vi.mock("./auth", () => ({ getCurrentUser: mocks.user }));
vi.mock("./workspace", () => ({
  loadWorkspace: mocks.load,
  writeWorkspace: mocks.save,
  SaveConflict: class extends Error {},
}));
vi.mock("./billing", () => ({
  billingEnabled: () => true,
  createCheckoutSession: mocks.checkout,
  getStripeClient: () => ({
    checkout: { sessions: { retrieve: mocks.retrieve } },
  }),
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
it("blocks unverified users and reuses open sessions while awaiting a signed event", async () => {
  const base = "https://example.test";
  vi.stubEnv("APP_URL", base);
  const post = () =>
    POST(
      new Request(base + "/api/billing/checkout", {
        method: "POST",
        headers: { origin: base },
        body: new URLSearchParams({ plan: "starter" }),
      }),
    );
  mocks.user
    .mockResolvedValueOnce({ id: "studio" })
    .mockResolvedValue({
      id: "studio",
      email: "owner@example.test",
      emailVerifiedAt: "verified",
    });
  expect((await post()).headers.get("location")).toBe(
    base + "/dashboard/settings",
  );
  expect(mocks.checkout).not.toHaveBeenCalled();
  const workspace = { subscriptions: [{ studioId: "studio", plan: "free" }] };
  mocks.load.mockResolvedValue(workspace);
  const session = {
    id: "cs_fixture",
    url: "https://example.test/test-checkout",
    status: "open",
  };
  mocks.checkout.mockResolvedValue(session);
  expect((await post()).headers.get("location")).toBe(session.url);
  mocks.retrieve
    .mockResolvedValueOnce(session)
    .mockResolvedValueOnce({ status: "complete" });
  expect((await post()).headers.get("location")).toBe(session.url);
  expect((await post()).headers.get("location")).toContain("checkout=pending");
  expect(mocks.checkout).toHaveBeenCalledTimes(1);
  expect(workspace.subscriptions[0].plan).toBe("free");
});
