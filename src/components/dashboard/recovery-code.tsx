"use client";
import { useActionState } from "react";
import { generateCodeAction } from "@/app/actions/recovery";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function RecoveryCode() {
  const [state, action, pending] = useActionState(generateCodeAction, {
    error: "",
  });
  return (
    <form action={action} className="space-y-3">
      <Label htmlFor="current-password">Current password</Label>
      <Input
        type="password"
        id="current-password"
        name="password"
        autoComplete="current-password"
        required
        maxLength={128}
      />
      <Button disabled={pending} variant="outline">
        {pending ? "Generating..." : "Generate recovery code"}
      </Button>
      {state.error && (
        <p role="alert" className="text-sm text-red-700">
          {state.error}
        </p>
      )}
      {state.code && (
        <div role="status" className="space-y-2 text-sm">
          <p>
            Store this code in your password manager now. It replaces your
            previous code and can only be used once.
          </p>
          <code className="block select-all break-all bg-zinc-100 p-3">
            {state.code}
          </code>
        </div>
      )}
    </form>
  );
}
