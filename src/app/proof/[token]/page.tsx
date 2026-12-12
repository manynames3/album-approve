import { progress } from "@/server/progress";
import { LockKeyhole } from "lucide-react";
import { unlockProofAction } from "@/app/actions/proof";
import { BrandMark, BrandWordmark } from "@/components/brand";
import { ProofViewer } from "@/components/proof/proof-viewer";
import { DemoFunnel } from "@/components/marketing/demo-funnel";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { hasProofAccess } from "@/server/proof-access";
import { DEMO_SHARE_TOKEN, getProofByToken } from "@/server/store";

export const dynamic = "force-dynamic";

export default async function ProofPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{
    client?: string;
    email?: string;
    receipt?: string;
    error?: string;
  }>;
}) {
  const { token } = await params;
  const query = await searchParams;
  const accessGranted = await hasProofAccess(token);
  const proof = await getProofByToken(token, undefined, accessGranted);

  if (!proof) {
    return (
      <main className="min-h-screen bg-zinc-950 px-4 py-10 text-white">
        <div className="mx-auto max-w-md">
          <div className="mb-8 flex items-center gap-3">
            <BrandMark tone="light" />
            <div>
              <BrandWordmark className="text-[0.68rem] tracking-[0.2em]" />
              <p className="mt-1 flex items-center gap-1.5 text-sm text-zinc-400">
                <LockKeyhole className="size-3.5" aria-hidden="true" />
                Secure album proof
              </p>
            </div>
          </div>
          <Card className="bg-white text-zinc-950">
            <CardHeader>
              <CardTitle>Enter proof password</CardTitle>
              <CardDescription>
                This link is either password protected, expired, or unavailable.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {query.error ? (
                <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
                  {query.error === "limit"
                    ? "Too many attempts. Try again in one minute."
                    : "Password was not accepted."}
                </p>
              ) : null}
              <form action={unlockProofAction} className="space-y-4">
                <input type="hidden" name="token" value={token} />
                <div className="space-y-2">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    name="password"
                    type="password"
                    autoFocus
                  />
                </div>
                <Button className="w-full">Open proof</Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </main>
    );
  }

  return (
    <>
      {token === DEMO_SHARE_TOKEN ? <DemoFunnel /> : null}
      <ProofViewer
        key={proof.revision + (proof.receipt?.id || "")}
        reviewed={await progress(
          token,
          proof.revision,
          proof.spreads.map((s) => s.id),
        )}
        proof={{
          linkId: proof.linkId,
          openDigest: proof.openDigest,
          comparison: proof.comparison,
          studio: {
            name: proof.studio.name,
            brandColor: proof.studio.brandColor,
            logoUrl: proof.studio.logoUrl?.startsWith("https://")
              ? proof.studio.logoUrl
              : undefined,
          },
          project: { id: proof.project.id, title: proof.project.title },
          version: proof.version,
          revision: proof.revision,
          spreads: proof.spreads.map(
            ({
              id,
              width,
              height,
              signedUrl,
              thumbnailUrl,
              storageKey,
              sourcePage,
            }) => ({
              id,
              width,
              height,
              signedUrl,
              thumbnailUrl,
              storageKey: token === DEMO_SHARE_TOKEN ? storageKey : "",
              sourcePage,
            }),
          ),
          comments: proof.comments.map(
            ({
              id,
              spreadId,
              authorName,
              body,
              x,
              y,
              createdAt,
              resolvedAt,
              replies,
            }) => ({
              id,
              spreadId,
              authorName,
              body,
              x,
              y,
              createdAt,
              resolvedAt,
              replies,
            }),
          ),
          receipt:
            proof.receipt?.decision === "approved" ||
            proof.receipt?.id === query.receipt
              ? proof.receipt
              : undefined,
        }}
        error={query.error}
        token={token}
        defaultName={token === DEMO_SHARE_TOKEN ? proof.client.name : ""}
        defaultEmail={token === DEMO_SHARE_TOKEN ? proof.client.email : ""}
      />
    </>
  );
}
