"use client";
import { Button } from "@/components/ui/button";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-lg space-y-5 px-6 py-24">
      <h1 className="text-2xl font-semibold">
        We couldn’t complete that request.
      </h1>
      <p role="alert" className="leading-6 text-zinc-600">
        Check the latest album before trying again. If you were saving a change,
        it may already appear there.
      </p>
      <Button onClick={reset}>Reload view</Button>
    </main>
  );
}
