import Link from "next/link";
import { signUpAction } from "@/app/actions/auth";
import { BrandMark } from "@/components/brand";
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

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const pilot = process.env.PROOFALBUM_STORAGE === "r2";
  const { error } = await searchParams;
  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-100 px-4 py-10">
      <Card className="w-full max-w-md bg-white">
        <CardHeader>
          <BrandMark className="mb-2" />
          <CardTitle>Create studio</CardTitle>
          <CardDescription>
            {pilot
              ? "Use your studio invitation to start a private pilot."
              : "Create an album and share a proof for review."}{" "}
            <Link
              href="/proof/demo-proof-token"
              className="font-medium text-teal-800 underline"
            >
              Try the sample without an account
            </Link>
          </CardDescription>
        </CardHeader>
        <CardContent>
          {process.env.PROOFALBUM_STORAGE === "memory" && (
            <p className="mb-4 text-sm text-amber-800">
              Temporary preview. Use fictional data. Workspaces can disappear
              between visits.
            </p>
          )}
          <form action={signUpAction} className="space-y-4">
            {pilot && (
              <div className="space-y-2">
                <Label htmlFor="invite">Studio invitation code</Label>
                <Input
                  id="invite"
                  name="invite"
                  type="password"
                  autoComplete="off"
                  required
                  maxLength={256}
                />
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="name">Studio name</Label>
              <Input
                id="name"
                name="name"
                placeholder="Avery Stone Photography"
                minLength={2}
                maxLength={80}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
              />
              <p className="text-xs text-zinc-600">
                Use at least 12 characters. Save this password securely. Email
                recovery is unavailable during the pilot.
              </p>
            </div>
            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error === "invite"
                  ? "Check your invitation code or contact the person who invited you."
                  : error === "limit"
                    ? "Too many attempts. Try again in a minute."
                    : error === "existing"
                      ? "Unable to create this studio. Try signing in."
                      : "Check your studio name, email and password."}
              </p>
            )}
            <Button className="w-full">Create account</Button>
          </form>
          <p className="mt-4 text-sm text-zinc-600">
            Already have access?{" "}
            <Link href="/sign-in" className="font-medium text-teal-700">
              Sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
