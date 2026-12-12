import type { Approval, Reply, Studio } from "@/server/types";
import { Download } from "lucide-react";
import { formatDateTime } from "@/lib/format";

export function Thread({ replies }: { replies?: Reply[] }) {
  return replies?.length ? (
    <ol className="mt-3 space-y-3 border-l-2 border-zinc-200 pl-3">
      {replies.map((r) => (
        <li key={r.id} className="text-sm [overflow-wrap:anywhere]">
          <p className="text-xs font-medium">
            {r.authorName}
            {r.role === "studio" ? " · Studio" : ""}
          </p>
          <time className="text-[11px] text-zinc-500" dateTime={r.createdAt}>
            {formatDateTime(r.createdAt)}
          </time>
          <p className="mt-1 whitespace-pre-wrap">{r.body}</p>
        </li>
      ))}
    </ol>
  ) : null;
}

export function Receipt({
  studio,
  title,
  number,
  record,
  revision,
  count,
}: {
  studio: Studio["name"];
  title: string;
  number: number;
  record: Pick<Approval, "id" | "createdAt" | "decision" | "acceptedNotes">;
  revision: string;
  count: number;
}) {
  if (record.decision !== "approved" || !revision) return null;
  const lines = [
    studio,
    "Album approval receipt",
    "Album: " + title,
    "Approved for production: version " + number,
    "Spreads: " + count,
    "Approved at (UTC): " + record.createdAt,
    "Open comments accepted as-is: " + (record.acceptedNotes?.length ?? 0),
    "Receipt: " + record.id,
    "Revision: " + revision,
  ];
  return (
    <a
      className="mt-2 inline-flex items-center gap-2 text-sm font-medium underline underline-offset-4"
      download={"approval-v" + number + "-" + record.id + ".txt"}
      href={
        "data:text/plain;charset=utf-8," + encodeURIComponent(lines.join("\n"))
      }
    >
      <Download className="size-4" aria-hidden />
      Download receipt
    </a>
  );
}
