"use client";

import { useAlbumTouch } from "./use-album-touch";
import { useRouter } from "next/navigation";
import { Compare } from "./compare";
import { Thread, Receipt } from "./review-details";
import { useDrafts } from "./use-drafts";
import { markReviewedAction } from "@/app/actions/proof";
import Image from "next/image";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useFormStatus } from "react-dom";
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  Minus,
  Plus,
  Scan,
  X,
} from "lucide-react";
import {
  addProofCommentAction,
  submitProofDecisionAction,
} from "@/app/actions/proof";
import { StatusBadge } from "@/components/app/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  SpreadCanvas,
  type SpreadPin,
  type CanvasComment,
} from "./spread-canvas";
import { getDemoAlbumAsset } from "@/lib/demo-album";
import { formatDateTime } from "@/lib/format";
import type { ApprovalDecision, GuestProof } from "@/server/types";

type ProofViewerProps = {
  proof: GuestProof;
  token: string;
  defaultName: string;
  defaultEmail: string;
  error?: string;
  reviewed: string[];
};

export function ProofViewer({
  proof,
  token,
  defaultName,
  defaultEmail,
  error,
  reviewed: initialReviewed,
}: ProofViewerProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [fullScreen, setFullScreen] = useState(false);
  const router = useRouter();
  const [reviewed, setReviewed] = useState(initialReviewed);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState("");
  const [ready, setReady] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  const { drafts, save, volatile } = useDrafts(
    "proof:" + proof.linkId + ":" + proof.revision,
  );
  const [composerOpen, setComposerOpen] = useState(false);
  const [selectedComment, setSelectedComment] = useState<string | null>(null);
  const [fallbackIdentity, setFallbackIdentity] = useState({
    name: defaultName,
    email: defaultEmail,
  });
  const [decision, setDecision] = useState<ApprovalDecision>("approved");
  const [decisionOpen, setDecisionOpen] = useState(false);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const identityKey = "album-approve.reviewer." + proof.project.id;
  const storedIdentity = useSyncExternalStore(
    subscribeReviewerIdentity,
    () => {
      try {
        return sessionStorage.getItem(identityKey);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const { name: clientName, email: clientEmail } = parseReviewerIdentity(
    storedIdentity,
    fallbackIdentity,
  );

  const activeSpread = proof.spreads[activeIndex] || proof.spreads[0];
  const draft = drafts[activeSpread?.id];
  const draftPin = draft?.pin ?? null;
  function setDraftPin(pin: SpreadPin | null) {
    save(activeSpread.id, { ...draft, body: draft?.body || "", pin });
  }
  const remaining = proof.spreads.filter((s) => !reviewed.includes(s.id));
  const unsent = proof.spreads.findIndex((s) => drafts[s.id]?.body.trim());
  const blocked =
    remaining.length > 0 ||
    unsent !== -1 ||
    !!drafts.changes_requested?.body.trim();
  const accent = /^#[\da-f]{6}$/i.test(proof.studio.brandColor || "")
    ? proof.studio.brandColor!
    : "#0f766e";
  async function review() {
    const index = activeIndex;
    setPending(true);
    setProblem("");
    try {
      const updated = await markReviewedAction(
        token,
        proof.revision,
        activeSpread.id,
      );
      if (!updated) {
        setProblem("This proof has changed. Refresh before reviewing.");
        return;
      }
      setReviewed(updated);
      const next = proof.spreads.findIndex(
        (s, i) => i > index && !updated.includes(s.id),
      );
      const first = proof.spreads.findIndex((s) => !updated.includes(s.id));
      if (first >= 0) moveSpread(next >= 0 ? next : first);
      else {
        setFullScreen(false);
        requestAnimationFrame(() =>
          document
            .querySelector("[data-review-decision]")
            ?.scrollIntoView({ block: "nearest" }),
        );
      }
    } catch {
      setProblem("Review not saved. Check your connection and retry.");
    } finally {
      setPending(false);
    }
  }
  const activeComments = proof.comments
    .filter((comment) => comment.spreadId === activeSpread?.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const pins: CanvasComment[] = activeComments.flatMap((comment, index) =>
    comment.x !== undefined && comment.y !== undefined
      ? [
          {
            id: comment.id,
            number: index + 1,
            body: comment.body,
            x: comment.x,
            y: comment.y,
            resolved: Boolean(comment.resolvedAt),
          },
        ]
      : [],
  );
  const locked =
    proof.version.status === "approved" || !!proof.version.approvedAt;
  const incomplete = proof.spreads.some((s) => s.sourcePage);
  const unresolvedCount = proof.comments.filter(
    (comment) => !comment.resolvedAt,
  ).length;
  const isSampleAlbum = proof.spreads.some((spread) =>
    getDemoAlbumAsset(spread.storageKey),
  );

  function changeIdentity(name: string, email: string) {
    setFallbackIdentity({ name, email });
    try {
      sessionStorage.setItem(identityKey, JSON.stringify({ name, email }));
      window.dispatchEvent(new Event("album-approve:reviewer"));
    } catch {}
  }

  // A cookie write refreshes server props, not the reviewer's position.
  // ProofViewer remounts when the ordered revision changes.
  const [spreadIds] = useState(() => proof.spreads.map((s) => s.id));
  useEffect(() => {
    function restoreSpread() {
      const id = window.location.hash.replace("#spread-", "");
      const index = spreadIds.indexOf(id);
      if (index >= 0) {
        setActiveIndex(index);
        setComposerOpen(false);
      }
    }
    restoreSpread();
    window.addEventListener("hashchange", restoreSpread);
    return () => window.removeEventListener("hashchange", restoreSpread);
  }, [spreadIds]);

  useEffect(() => {
    if (composerOpen && !fullScreen) composerRef.current?.focus();
  }, [composerOpen, fullScreen, draftPin?.x, draftPin?.y]);

  useEffect(() => {
    if (selectedComment) {
      document
        .getElementById("comment-" + selectedComment)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [selectedComment]);

  const moveSpread = useCallback(
    (index: number) => {
      window.history.replaceState(
        null,
        "",
        "#spread-" + proof.spreads[index]?.id,
      );
      setActiveIndex(Math.max(0, Math.min(proof.spreads.length - 1, index)));
      setComposerOpen(false);
      setSelectedComment(null);
      setZoom(1);
    },
    [proof.spreads],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (
        decisionOpen ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        target?.closest("input, textarea, select, [contenteditable=true]")
      )
        return;
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        const targetIndex = activeIndex + (event.key === "ArrowRight" ? 1 : -1);
        if (proof.spreads[targetIndex]) moveSpread(targetIndex);
      }
      if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        setZoom((value) => Math.min(3, value + 0.25));
      }
      if (event.key === "-") {
        event.preventDefault();
        setZoom((value) => Math.max(1, value - 0.25));
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [decisionOpen, proof.spreads, activeIndex, moveSpread]);

  function placePin(pin: SpreadPin) {
    if (locked) return;
    if (!draft?.parentId) setDraftPin(pin);
    setSelectedComment(null);
    setComposerOpen(true);
    setFullScreen(false);
  }

  function finishReview(nextDecision: ApprovalDecision) {
    setDecision(nextDecision);
    setDecisionOpen(true);
  }

  if (!activeSpread) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 p-6">
        <div className="max-w-md text-center">
          <p className="text-sm text-zinc-500">{proof.studio.name}</p>
          <h1 className="mt-3 break-words text-2xl font-semibold">
            {proof.project.title}
          </h1>
          <p className="mt-4 text-sm leading-6 text-zinc-600">
            The studio has not added any spreads to this version yet. Contact
            your photographer for an updated proof.
          </p>
        </div>
      </main>
    );
  }

  const progressBar = !locked && !incomplete && (
    <div className="my-3 flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-28 text-xs text-zinc-600" aria-live="polite">
        {reviewed.length} of {proof.spreads.length} reviewed
        <div className="mt-1.5 h-1 rounded-full bg-zinc-200">
          <div
            className="h-full rounded-full transition-all"
            style={{
              width: (100 * reviewed.length) / proof.spreads.length + "%",
              backgroundColor: accent,
            }}
          />
        </div>
      </div>
      {reviewed.includes(activeSpread.id) ? (
        remaining.length ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => moveSpread(proof.spreads.indexOf(remaining[0]))}
          >
            Next unreviewed
          </Button>
        ) : (
          <span className="text-sm">All spreads reviewed</span>
        )
      ) : (
        <Button
          disabled={pending || ready !== activeSpread.id}
          size="sm"
          onClick={review}
        >
          <Check className="size-4" aria-hidden />
          {pending ? "Saving..." : "Mark reviewed"}
        </Button>
      )}
      {problem && (
        <p role="alert" className="w-full text-xs text-red-700">
          {problem}
        </p>
      )}
    </div>
  );
  const albumSurface = (
    <AlbumSurface
      onReady={setReady}
      spread={activeSpread}
      projectTitle={proof.project.title}
      index={activeIndex}
      count={proof.spreads.length}
      zoom={zoom}
      fullScreen={fullScreen}
      pins={pins}
      draftPin={draftPin}
      selectedPin={selectedComment}
      onPlacePin={locked ? undefined : placePin}
      onSelectPin={(id) => {
        setOpenOnly(false);
        setSelectedComment(id);
        setFullScreen(false);
      }}
      onMove={moveSpread}
      onZoom={setZoom}
      onFullScreen={() => {
        setZoom(1);
        setFullScreen((value) => !value);
      }}
    />
  );

  return (
    <main data-proof-root className="min-h-screen bg-white text-zinc-950">
      {isSampleAlbum ? (
        <div className="border-b border-zinc-200 bg-zinc-50 px-4 py-2 text-center text-xs leading-5 text-zinc-500">
          Generated sample wedding album. Public preview: use sample files only.
        </div>
      ) : null}
      <header
        style={{ borderTop: "3px solid " + accent }}
        className="border-b border-zinc-200"
      >
        <div className="mx-auto flex max-w-[1720px] flex-wrap items-center justify-between gap-4 px-4 py-5 sm:px-7">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-xs font-medium text-zinc-600 [overflow-wrap:anywhere]">
              {proof.studio.logoUrl && (
                <Image
                  unoptimized
                  referrerPolicy="no-referrer"
                  src={proof.studio.logoUrl}
                  width={96}
                  height={32}
                  className="max-h-8 w-auto max-w-24 object-contain"
                  alt=""
                  onError={(e) => (e.currentTarget.hidden = true)}
                />
              )}
              {proof.studio.name}
            </p>
            <h1 className="mt-1 break-words text-xl font-medium">
              {proof.project.title}
            </h1>
          </div>
          <div className="flex shrink-0 items-center gap-3 text-xs text-zinc-500">
            <span>Version {proof.version.versionNumber}</span>
            <StatusBadge status={proof.version.status} />
          </div>
        </div>
      </header>

      {error && (
        <p role="alert" className="bg-amber-50 text-center text-sm p-4">
          {error === "limit"
            ? "Too many submissions. Wait one minute and try again."
            : "This album has changed. Your submission was not saved. Review the latest spreads before trying again."}
        </p>
      )}
      {proof.receipt ? (
        <div
          role="status"
          className="border-b border-teal-100 bg-teal-50 px-4 py-3 text-center text-sm text-teal-900"
        >
          {proof.receipt.decision === "approved"
            ? "Your approval was recorded"
            : "Your change request was recorded"}{" "}
          for version {proof.version.versionNumber}.{" "}
          <span className="block text-xs break-all mt-1">
            {formatDateTime(proof.receipt.createdAt)} · Receipt{" "}
            {proof.receipt.id}
          </span>
          <Receipt
            studio={proof.studio.name}
            title={proof.project.title}
            number={proof.version.versionNumber}
            count={proof.spreads.length}
            record={proof.receipt}
            revision={proof.revision}
          />
        </div>
      ) : null}

      <div
        data-proof-workspace
        className="mx-auto grid max-w-[1720px] lg:grid-cols-[minmax(0,1fr)_320px]"
      >
        <section
          aria-label="Album spreads"
          className="min-w-0 bg-zinc-50 p-3 sm:p-6"
        >
          <Compare proof={proof} index={activeIndex} onMove={moveSpread} />
          {!fullScreen ? (
            albumSurface
          ) : (
            <div className="h-[min(62svh,620px)]" />
          )}
          {progressBar}
          <div className="mt-5 flex items-center justify-between gap-3 text-xs text-zinc-500">
            <span>{proof.spreads.length} spreads</span>
            <a href="#feedback" className="text-teal-800 underline">
              {activeComments.length}{" "}
              {activeComments.length === 1 ? "comment" : "comments"} · Feedback
            </a>
          </div>
          <div
            aria-label="Choose a spread"
            className="mt-3 flex gap-3 overflow-x-auto pb-3"
          >
            {proof.spreads.map((spread, index) => {
              const sample = getDemoAlbumAsset(spread.storageKey);
              const count = proof.comments.filter(
                (comment) => comment.spreadId === spread.id,
              ).length;
              return (
                <button
                  key={spread.id}
                  type="button"
                  aria-label={
                    "View spread " +
                    (index + 1) +
                    (sample ? ": " + sample.title : "")
                  }
                  title={
                    reviewed.includes(spread.id) ? "Reviewed" : "Not reviewed"
                  }
                  aria-current={index === activeIndex ? "true" : undefined}
                  className={
                    "w-28 shrink-0 rounded-md border p-1.5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 " +
                    (index === activeIndex
                      ? "border-teal-700 bg-white"
                      : "border-zinc-200 bg-white/60 hover:border-zinc-400")
                  }
                  onClick={() => moveSpread(index)}
                >
                  <Image
                    src={spread.thumbnailUrl}
                    alt=""
                    width={spread.width || 1400}
                    height={spread.height || 900}
                    unoptimized
                    className="h-14 w-full object-contain"
                  />
                  <span className="mt-1.5 flex justify-between gap-2 text-[11px] text-zinc-500">
                    <span>
                      {reviewed.includes(spread.id) && (
                        <Check
                          aria-label="Reviewed"
                          className="inline size-3 text-teal-800"
                        />
                      )}{" "}
                      {index + 1}
                      {sample ? " · " + sample.title : ""}
                    </span>
                    {count ? (
                      <span aria-label={count + " comments"}>{count}</span>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <aside
          aria-label="Album feedback"
          id="feedback"
          className="min-w-0 border-t border-zinc-200 lg:border-t-0 lg:border-l"
        >
          <section className="border-b border-zinc-200 p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">Feedback</h2>
              <span className="text-xs text-zinc-500">
                Spread {activeIndex + 1}
              </span>
            </div>
            <p className="mt-2 break-words text-xs text-zinc-500">
              Reviewing as {clientName || "guest"}
            </p>
            {!locked && !composerOpen ? (
              <Button
                variant="outline"
                className="mt-4 w-full"
                onClick={() => {
                  setComposerOpen(true);
                }}
              >
                <MessageSquarePlus className="size-4" aria-hidden />{" "}
                {draft?.body || draftPin ? "Resume draft" : "Add comment"}
              </Button>
            ) : null}

            {!locked && composerOpen ? (
              <form
                action={async (data) => {
                  data.set("inline", "1");
                  await addProofCommentAction(data);
                  save(activeSpread.id);
                  setComposerOpen(false);
                  router.replace(
                    location.pathname +
                      "?saved=comment#spread-" +
                      activeSpread.id,
                    { scroll: false },
                  );
                  router.refresh();
                }}
                key={activeSpread.id}
                className="mt-4 space-y-3"
              >
                <input type="hidden" name="token" value={token} />
                <input type="hidden" name="revision" value={proof.revision} />
                <input type="hidden" name="spreadId" value={activeSpread.id} />
                {draft?.parentId && (
                  <>
                    <input
                      type="hidden"
                      name="parentId"
                      value={draft.parentId}
                    />
                    <p className="line-clamp-3 text-xs text-zinc-600">
                      Reply to:{" "}
                      {activeComments.find((c) => c.id === draft.parentId)
                        ?.body || "Thread no longer available"}
                    </p>
                  </>
                )}
                {draftPin ? (
                  <>
                    <input type="hidden" name="x" value={draftPin.x} />
                    <input type="hidden" name="y" value={draftPin.y} />
                  </>
                ) : null}
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="comment-body">
                    {draft?.parentId
                      ? "Your reply"
                      : draftPin
                        ? "Pinned comment"
                        : "Spread comment"}
                  </Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Cancel comment"
                    title="Cancel comment"
                    onClick={() => {
                      setComposerOpen(false);
                    }}
                  >
                    <X className="size-4" aria-hidden />
                  </Button>
                </div>
                <Textarea
                  ref={composerRef}
                  id="comment-body"
                  value={draft?.body || ""}
                  onChange={(e) =>
                    save(activeSpread.id, { ...draft, body: e.target.value })
                  }
                  name="body"
                  required
                  minLength={2}
                  maxLength={1200}
                  rows={3}
                  placeholder="What would you like changed?"
                />
                {draft && (
                  <button
                    type="button"
                    className="mr-3 text-xs text-red-800 underline"
                    onClick={() => {
                      save(activeSpread.id);
                      setComposerOpen(false);
                    }}
                  >
                    Discard draft
                  </button>
                )}
                {volatile && (
                  <p className="text-xs">
                    Storage unavailable. Reloading will clear this draft.
                  </p>
                )}
                {draftPin ? (
                  <button
                    type="button"
                    className="text-xs text-zinc-500 underline underline-offset-4"
                    onClick={() => setDraftPin(null)}
                  >
                    Remove location pin
                  </button>
                ) : null}
                <ReviewerFields
                  prefix="comment"
                  nameField="authorName"
                  emailField="authorEmail"
                  name={clientName}
                  email={clientEmail}
                  onChange={changeIdentity}
                />
                <SubmitButton pendingLabel="Saving comment...">
                  <MessageSquarePlus className="size-4" aria-hidden />{" "}
                  {draft?.parentId ? "Send reply" : "Save comment"}
                </SubmitButton>
              </form>
            ) : null}
          </section>

          <label className="flex items-center gap-2 px-5 pt-4 text-xs">
            <input
              type="checkbox"
              checked={openOnly}
              onChange={(e) => setOpenOnly(e.target.checked)}
            />
            Open across album ({unresolvedCount})
          </label>
          <section
            data-comment-list
            className="max-h-[440px] overflow-y-auto p-5 lg:max-h-[min(45svh,440px)]"
          >
            {openOnly ? (
              <ul className="space-y-4">
                {!unresolvedCount && (
                  <li className="text-sm">No open comments.</li>
                )}
                {proof.comments
                  .filter((c) => !c.resolvedAt)
                  .map((c) => {
                    const i = proof.spreads.findIndex(
                      (s) => s.id === c.spreadId,
                    );
                    return (
                      <li key={c.id}>
                        <button
                          className="w-full text-left text-sm [overflow-wrap:anywhere]"
                          onClick={() => {
                            moveSpread(i);
                            setOpenOnly(false);
                            setSelectedComment(c.id);
                          }}
                        >
                          <span className="block text-xs font-semibold text-teal-800">
                            Spread {i + 1} · {c.authorName}
                          </span>
                          {c.body}
                        </button>
                      </li>
                    );
                  })}
              </ul>
            ) : activeComments.length ? (
              <ol className="space-y-5">
                {activeComments.map((comment, index) => (
                  <li
                    key={comment.id}
                    id={"comment-" + comment.id}
                    tabIndex={-1}
                    className={
                      "rounded-md p-2 -mx-2 " +
                      (selectedComment === comment.id
                        ? "bg-teal-50 ring-1 ring-teal-200"
                        : "")
                    }
                  >
                    <div className="flex items-start gap-2">
                      {comment.x !== undefined && comment.y !== undefined ? (
                        <button
                          type="button"
                          title="Select this comment pin"
                          aria-label={"Select comment " + (index + 1)}
                          className="flex size-5 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-[10px] font-medium"
                          onClick={() => setSelectedComment(comment.id)}
                        >
                          {index + 1}
                        </button>
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-xs font-medium">
                          {comment.authorName}
                        </p>
                        <p className="mt-0.5 text-[11px] text-zinc-400">
                          {formatDateTime(comment.createdAt)}
                        </p>
                      </div>
                      {comment.resolvedAt ? (
                        <Check
                          className="size-3.5 shrink-0 text-teal-700"
                          aria-label="Resolved"
                        />
                      ) : null}
                    </div>
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-zinc-600">
                      {comment.body}
                    </p>
                    <Thread replies={comment.replies} />
                    {!locked && !comment.resolvedAt && (
                      <button
                        className="mt-2 text-xs font-medium underline underline-offset-4"
                        disabled={
                          !!draft?.body && draft.parentId !== comment.id
                        }
                        onClick={() => {
                          save(activeSpread.id, {
                            parentId: comment.id,
                            body: draft?.body || "",
                          });
                          setComposerOpen(true);
                          composerRef.current?.focus();
                        }}
                      >
                        Reply
                      </button>
                    )}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="py-4 text-sm leading-6 text-zinc-400">
                No comments on this spread.
              </p>
            )}
          </section>

          <section
            data-review-decision
            className="border-t border-zinc-200 p-5"
          >
            {locked ? (
              <p className="text-sm">
                Version {proof.version.versionNumber} is approved and locked.
                Contact your photographer for a revision.
              </p>
            ) : incomplete ? (
              <p className="text-sm">
                Ask the studio for JPG or PNG spreads before approval.
              </p>
            ) : (
              <>
                <h2 className="text-sm font-semibold">Finish your review</h2>
                {remaining.length > 0 && (
                  <button
                    className="mt-2 text-left text-xs underline"
                    onClick={() => {
                      moveSpread(proof.spreads.indexOf(remaining[0]));
                      document
                        .querySelector("[data-album-viewport]")
                        ?.scrollIntoView({ block: "center" });
                    }}
                  >
                    Review {remaining.length} remaining before approval
                  </button>
                )}
                {unsent !== -1 && (
                  <button
                    className="mt-2 block text-xs underline"
                    onClick={() => {
                      moveSpread(unsent);
                      setComposerOpen(true);
                    }}
                  >
                    Send or discard your draft on spread {unsent + 1}
                  </button>
                )}
                {drafts.changes_requested?.body && (
                  <p className="mt-2 text-xs">
                    Finish or clear your change request before approval.
                  </p>
                )}
                <p className="mt-2 text-xs leading-5 text-zinc-500">
                  Your decision is recorded against version{" "}
                  {proof.version.versionNumber}. {unresolvedCount} open{" "}
                  {unresolvedCount === 1 ? "comment" : "comments"} across this
                  album.
                </p>
                <Button
                  className="mt-4 w-full"
                  disabled={blocked}
                  onClick={() => finishReview("approved")}
                >
                  <CheckCircle2 className="size-4" aria-hidden /> Approve album
                </Button>
                <Button
                  variant="outline"
                  className="mt-2 w-full"
                  onClick={() => finishReview("changes_requested")}
                >
                  Request changes
                </Button>
              </>
            )}
          </section>
        </aside>
      </div>

      <Dialog
        open={fullScreen}
        onOpenChange={(open) => {
          setFullScreen(open);
          setZoom(1);
        }}
      >
        <DialogContent
          showCloseButton={false}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            requestAnimationFrame(() => {
              if (composerOpen) composerRef.current?.focus();
              else
                document
                  .querySelector<HTMLButtonElement>(
                    '[data-proof-root] button[aria-label="Full screen"]',
                  )
                  ?.focus();
            });
          }}
          className="inset-0 top-0 left-0 flex h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none bg-zinc-50 p-3 sm:max-w-none sm:p-6"
        >
          <DialogTitle className="sr-only">
            {proof.project.title} full screen
          </DialogTitle>
          <DialogDescription className="sr-only">
            Album spread detail view.
          </DialogDescription>
          {albumSurface}
          {progressBar}
        </DialogContent>
      </Dialog>

      <Dialog open={decisionOpen} onOpenChange={setDecisionOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-lg sm:max-w-md">
          <DialogTitle>
            {decision === "approved"
              ? "Approve this album?"
              : "Request album changes"}
          </DialogTitle>
          <DialogDescription>
            This decision applies to version {proof.version.versionNumber}.
            {unresolvedCount
              ? " There are " + unresolvedCount + " open comments."
              : ""}
          </DialogDescription>
          <form
            action={async (data) => {
              data.set("inline", "1");
              const receipt = await submitProofDecisionAction(data);
              if (receipt) {
                save(decision);
                router.replace(location.pathname + "?receipt=" + receipt);
              }
            }}
            className="space-y-4"
          >
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="revision" value={proof.revision} />
            <input type="hidden" name="decision" value={decision} />
            {decision === "approved" && unresolvedCount > 0 && (
              <fieldset className="space-y-2 rounded-md bg-amber-50 p-3 text-sm">
                <legend className="sr-only">Open comments</legend>
                {proof.comments
                  .filter((c) => !c.resolvedAt)
                  .map((c) => (
                    <div key={c.id} className="[overflow-wrap:anywhere]">
                      <strong>
                        Spread{" "}
                        {proof.spreads.findIndex((s) => s.id === c.spreadId) +
                          1}
                      </strong>{" "}
                      · {c.body}
                      <Thread replies={c.replies} />
                    </div>
                  ))}
                <label className="flex gap-2">
                  <input
                    type="checkbox"
                    name="acceptedDigest"
                    required
                    value={proof.openDigest}
                  />
                  Accept these comments as-is and close them without further
                  changes.
                </label>
              </fieldset>
            )}
            <ReviewerFields
              prefix="decision"
              nameField="clientName"
              emailField="clientEmail"
              name={clientName}
              email={clientEmail}
              onChange={changeIdentity}
            />
            <div className="space-y-2">
              <Label htmlFor="decision-message">
                {decision === "approved"
                  ? "Approval note (optional)"
                  : "What needs to change?"}
              </Label>
              <Textarea
                id="decision-message"
                value={drafts[decision]?.body || ""}
                onChange={(e) => save(decision, { body: e.target.value })}
                name="message"
                maxLength={1200}
                required={decision === "changes_requested"}
                rows={3}
              />
            </div>
            {decision === "approved" ? (
              <label className="flex items-start gap-2 text-sm leading-6 text-zinc-600">
                <input
                  type="checkbox"
                  name="confirmed"
                  required
                  className="mt-1.5 accent-teal-700"
                />{" "}
                I approve version {proof.version.versionNumber} for production.
              </label>
            ) : null}
            <SubmitButton pendingLabel="Recording decision...">
              {decision === "approved"
                ? "Confirm approval"
                : "Send change request"}
            </SubmitButton>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  );
}

function ReviewerFields({
  prefix,
  nameField,
  emailField,
  name,
  email,
  onChange,
}: {
  prefix: string;
  nameField: string;
  emailField: string;
  name: string;
  email: string;
  onChange: (name: string, email: string) => void;
}) {
  return (
    <div className="grid gap-3">
      <div className="space-y-1.5">
        <Label htmlFor={prefix + "-name"}>Your name</Label>
        <Input
          id={prefix + "-name"}
          name={nameField}
          autoComplete="name"
          value={name}
          required
          minLength={2}
          maxLength={100}
          onChange={(event) => onChange(event.target.value, email)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={prefix + "-email"}>Email</Label>
        <Input
          id={prefix + "-email"}
          name={emailField}
          autoComplete="email"
          type="email"
          value={email}
          required
          maxLength={254}
          onChange={(event) => onChange(name, event.target.value)}
        />
      </div>
    </div>
  );
}

function SubmitButton({
  pendingLabel,
  children,
}: {
  pendingLabel: string;
  children: ReactNode;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="w-full" disabled={pending}>
      {pending ? pendingLabel : children}
    </Button>
  );
}

function AlbumSurface({
  onReady,
  spread,
  projectTitle,
  index,
  count,
  zoom,
  fullScreen,
  pins,
  draftPin,
  selectedPin,
  onPlacePin,
  onSelectPin,
  onMove,
  onZoom,
  onFullScreen,
}: {
  onReady: (s: string) => void;
  spread: GuestProof["spreads"][number];
  projectTitle: string;
  index: number;
  count: number;
  zoom: number;
  fullScreen: boolean;
  pins: CanvasComment[];
  draftPin: SpreadPin | null;
  selectedPin: string | null;
  onPlacePin?: (pin: SpreadPin) => void;
  onSelectPin: (id: string) => void;
  onMove: (index: number) => void;
  onZoom: (zoom: number) => void;
  onFullScreen: () => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  useAlbumTouch(viewportRef, index, count, zoom, onZoom, onMove);
  const previous = useRef(index);
  useEffect(() => {
    const el = viewportRef.current;
    if (el && previous.current !== index) {
      el.scrollTo(0, 0);
      const page = el.querySelector("[data-spread-canvas]");
      if (page && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const direction = index > previous.current ? 1 : -1;
        const origin = direction === 1 ? "left center" : "right center";
        page.animate(
          [
            {
              transformOrigin: origin,
              transform:
                "perspective(1400px) rotateY(" + direction * 38 + "deg)",
              filter: "brightness(.83)",
            },
            {
              transformOrigin: origin,
              transform: "perspective(1400px) rotateY(0deg)",
              filter: "brightness(1)",
            },
          ],
          { duration: 410, easing: "cubic-bezier(.2,.7,.25,1)" },
        );
      }
    }
    previous.current = index;
  }, [index]);
  const [bounds, setBounds] = useState({ width: 0, height: 0 });
  const width = spread.width || 1400;
  const height = spread.height || 900;
  const ratio = width / height;
  const fitWidth = bounds.width
    ? Math.min(bounds.width, bounds.height * ratio)
    : 0;

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const observer = new ResizeObserver(() => {
      setBounds({
        width: Math.max(1, viewport.clientWidth - 32),
        height: Math.max(1, viewport.clientHeight - 32),
      });
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  return (
    <div className={fullScreen ? "flex min-h-0 flex-1 flex-col" : "min-w-0"}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Previous spread"
            title="Previous spread"
            disabled={index === 0}
            onClick={() => onMove(index - 1)}
          >
            <ChevronLeft className="size-4" aria-hidden />
          </Button>
          <span
            aria-live="polite"
            className="min-w-20 text-center text-xs tabular-nums text-zinc-500"
          >
            {index + 1} / {count}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Next spread"
            title="Next spread"
            disabled={index === count - 1}
            onClick={() => onMove(index + 1)}
          >
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Zoom out"
            title="Zoom out"
            disabled={zoom <= 1}
            onClick={() => onZoom(Math.max(1, zoom - 0.25))}
          >
            <Minus className="size-4" aria-hidden />
          </Button>
          <span className="w-10 text-center text-xs tabular-nums text-zinc-500">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Zoom in"
            title="Zoom in"
            disabled={zoom >= 3}
            onClick={() => onZoom(Math.min(3, zoom + 0.25))}
          >
            <Plus className="size-4" aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Fit spread"
            title="Fit spread"
            onClick={() => onZoom(1)}
          >
            <Scan className="size-4" aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={fullScreen ? "Exit full screen" : "Full screen"}
            title={fullScreen ? "Exit full screen" : "Full screen"}
            onClick={onFullScreen}
          >
            {fullScreen ? (
              <Minimize2 className="size-4" aria-hidden />
            ) : (
              <Maximize2 className="size-4" aria-hidden />
            )}
          </Button>
        </div>
      </div>
      <div
        ref={viewportRef}
        style={{ touchAction: zoom === 1 ? "pan-y" : "pan-x pan-y" }}
        data-album-viewport
        className={
          "overflow-auto bg-zinc-100/80 p-4 " +
          (fullScreen ? "min-h-0 flex-1" : "h-[280px] sm:h-[min(62svh,620px)]")
        }
      >
        <div
          style={{
            width: fitWidth ? fitWidth * zoom : "100%",
            marginInline: "auto",
            marginBlock: fitWidth
              ? Math.max(0, (bounds.height - (fitWidth / ratio) * zoom) / 2)
              : 0,
          }}
        >
          <SpreadCanvas
            key={spread.id + spread.signedUrl}
            onReady={() => onReady(spread.id)}
            src={spread.signedUrl}
            alt={projectTitle + " spread " + (index + 1)}
            width={width}
            height={height}
            priority
            pins={pins}
            draftPin={draftPin}
            selectedPin={selectedPin}
            onPlacePin={onPlacePin}
            onSelectPin={onSelectPin}
          />
        </div>
      </div>
    </div>
  );
}

function subscribeReviewerIdentity(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener("album-approve:reviewer", listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener("album-approve:reviewer", listener);
  };
}

function parseReviewerIdentity(
  serialized: string | null,
  fallback: { name: string; email: string },
) {
  try {
    const saved = JSON.parse(serialized || "null");
    if (typeof saved?.name === "string" && typeof saved?.email === "string")
      return saved;
  } catch {}
  return fallback;
}
