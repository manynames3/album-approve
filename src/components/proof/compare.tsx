import Image from "next/image";
import type { GuestProof } from "@/server/types";
import { useState } from "react";
import { Columns2 } from "lucide-react";

export function Compare({
  proof,
  index,
  onMove,
}: {
  proof: GuestProof;
  index: number;
  onMove: (n: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const diff = proof.comparison;
  if (!diff) return null;
  function label(i: number) {
    const e = diff!.entries[i];
    if (!e.previousNumber) return "Added";
    return (
      [
        e.changed ? "Replaced" : "",
        e.previousNumber !== i + 1 ? "Moved from " + e.previousNumber : "",
      ]
        .filter(Boolean)
        .join(" · ") || "Unchanged"
    );
  }
  const entry = diff.entries[index];
  const changes = diff.entries.flatMap((e, i) =>
    label(i) === "Unchanged" ? [] : [i],
  );
  return (
    <div className="mb-4 border-b border-zinc-200 pb-3 text-sm">
      <button
        className="flex w-full flex-wrap items-center gap-2 text-left font-medium"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Columns2 className="size-4" aria-hidden />
        {open ? "Close comparison" : "Compare with v" + diff.versionNumber}
        <span className="ml-auto text-xs text-zinc-600">
          Spread {index + 1} · {label(index)}
        </span>
      </button>
      {open && (
        <>
          <div className="my-3 flex flex-wrap gap-2 text-xs">
            {changes.map((i) => (
              <button
                className="underline underline-offset-4"
                key={i}
                onClick={() => onMove(i)}
              >
                Spread {i + 1}: {label(i)}
              </button>
            ))}
            {diff.removed.length > 0 && (
              <span>
                Removed from v{diff.versionNumber}: {diff.removed.join(", ")}
              </span>
            )}
            {!changes.length &&
              !diff.removed.length &&
              "No file or order changes."}
          </div>
          <div className="grid items-center gap-3 sm:grid-cols-2">
            {[entry.before, proof.spreads[index].signedUrl].map((src, i) => (
              <figure key={i}>
                <figcaption className="mb-1 text-xs text-zinc-600">
                  {i
                    ? "Current · v" + proof.version.versionNumber
                    : "Previous · v" + diff.versionNumber}
                </figcaption>
                {src ? (
                  <Image
                    src={src}
                    width={1400}
                    height={900}
                    unoptimized
                    className="h-auto w-full"
                    alt={i ? "Current spread" : "Previous spread"}
                  />
                ) : (
                  <p>New in this version</p>
                )}
              </figure>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
