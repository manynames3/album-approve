import Link from "next/link";
import type React from "react";
import { CheckCircle2, MessageSquareText, ShieldCheck } from "lucide-react";
import { signInAction } from "@/app/actions/auth";
import { BrandMark, BrandWordmark } from "@/components/brand";
import { Badge } from "@/components/ui/badge";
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

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; reset?: string }>;
}) {
  const { error, reset } = await searchParams;
  return (
    <main className="grid min-h-screen bg-zinc-100 px-4 py-8 lg:grid-cols-[1fr_460px] lg:px-8">
      <section className="hidden min-h-[calc(100vh-4rem)] flex-col justify-between rounded-xl border bg-zinc-950 p-8 text-white lg:flex">
        <Link
          href="/"
          className="flex items-center gap-3 text-sm font-semibold"
          aria-label="Album Approve home"
        >
          <BrandWordmark className="text-[0.9rem] tracking-[0.3em]" />
        </Link>
        <div className="max-w-xl">
          <Badge
            variant="outline"
            className="border-white/20 bg-white/10 text-white"
          >
            Studio workspace
          </Badge>
          <h1 className="mt-5 text-4xl font-semibold tracking-tight">
            Review albums, collect notes, and close approvals.
          </h1>
          <div className="mt-8 grid gap-3 text-sm text-zinc-300">
            <DemoPoint
              icon={ShieldCheck}
              label="Password-protected proof links"
            />
            <DemoPoint
              icon={MessageSquareText}
              label="Pinned spread-level feedback"
            />
            <DemoPoint icon={CheckCircle2} label="Versioned approvals" />
          </div>
        </div>
        <p className="text-sm text-zinc-400">
          Your studio workspace is separate from the public sample.
        </p>
      </section>

      <section className="flex min-h-[calc(100vh-4rem)] items-center justify-center lg:px-8">
        <Card className="w-full max-w-md bg-white">
          <CardHeader>
            <BrandMark className="mb-2 lg:hidden" />
            <CardTitle>Sign in</CardTitle>
            <CardDescription>
              Continue to the Album Approve studio workspace.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {process.env.PROOFALBUM_STORAGE === "memory" && (
              <p className="mb-4 text-sm text-amber-800">
                Temporary preview. Use fictional data. Workspaces can disappear
                between visits.
              </p>
            )}
            {reset === "done" && (
              <p role="status" className="mb-4 text-sm text-teal-800">
                Password changed. Sign in and generate a new recovery code in
                Settings.
              </p>
            )}
            <form action={signInAction} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="you@studio.com"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  minLength={12}
                  maxLength={128}
                />
              </div>
              {error && (
                <p role="alert" className="text-sm text-red-700">
                  {error === "limit"
                    ? "Too many attempts. Try again in a minute."
                    : "Check your email and password and try again."}
                </p>
              )}
              <Button className="w-full">Continue</Button>
            </form>
            <Link
              href="/recover"
              className="mt-4 inline-block text-sm text-teal-800 underline"
            >
              Forgot password?
            </Link>
            <p className="mt-4 text-sm text-zinc-600">
              New studio?{" "}
              <Link href="/sign-up" className="font-medium text-teal-700">
                Create an account
              </Link>
            </p>
          </CardContent>
        </Card>
      </section>
    </main>
  );
}

function DemoPoint({
  icon: Icon,
  label,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  label: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex size-8 items-center justify-center rounded-lg bg-white/10">
        <Icon className="size-4" aria-hidden={true} />
      </div>
      <span>{label}</span>
    </div>
  );
}
