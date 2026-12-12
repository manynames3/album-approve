import Link from "next/link";
import {
  requestResetAction,
  resetPasswordAction,
} from "@/app/actions/recovery";
import { emailEnabled } from "@/server/email";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
export default async function Recover({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const mail = emailEnabled();
  return (
    <main className="mx-auto max-w-md space-y-6 px-6 py-16 text-sm">
      <Link href="/sign-in" className="text-teal-800 underline">
        Back to sign in
      </Link>
      <h1 className="text-2xl font-semibold">Reset your studio password</h1>
      <p>
        Use the one-time recovery code you saved from Studio settings.
        {mail
          ? " You can also request a code at your verified email address."
          : " Still signed in on another device? Generate a code there using your current password."}
      </p>
      {mail && (
        <form action={requestResetAction} className="space-y-3 border-b pb-5">
          <Label htmlFor="verified">Verified email</Label>
          <Input name="email" id="verified" type="email" required />
          <Button variant="outline">Email a reset code</Button>
        </form>
      )}
      {status && (
        <p role="status">
          {status === "requested"
            ? "If that email is verified, check your inbox for a code. It expires in 15 minutes."
            : status === "limit"
              ? "Too many attempts. Try again in a minute."
              : status === "mismatch"
                ? "The passwords do not match."
                : "Check your address and code. Expired or used codes cannot be reused."}
        </p>
      )}
      <form action={resetPasswordAction} className="space-y-3">
        <Label htmlFor="email">Studio email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
        />
        <Label htmlFor="code">Recovery code</Label>
        <Input
          id="code"
          name="code"
          autoComplete="one-time-code"
          required
          maxLength={64}
        />
        <Label htmlFor="password">New password (12 characters minimum)</Label>
        <Input
          id="password"
          type="password"
          name="password"
          minLength={12}
          maxLength={128}
          autoComplete="new-password"
          required
        />
        <Label htmlFor="confirm">Confirm password</Label>
        <Input
          id="confirm"
          type="password"
          name="confirm"
          minLength={12}
          maxLength={128}
          autoComplete="new-password"
          required
        />
        <Button className="w-full">
          Reset password and sign out all devices
        </Button>
      </form>
    </main>
  );
}
