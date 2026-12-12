"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import {
  ArrowDown,
  ArrowUp,
  FileUp,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import {
  deleteSpreadAction,
  reorderSpreadAction,
  replaceSpreadAction,
  uploadSpreadsAction,
} from "@/app/actions/dashboard";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatBytes } from "@/lib/format";
import type { Spread } from "@/server/types";

type SpreadManagerSpread = Spread & {
  signedUrl: string;
  thumbnailUrl: string;
  commentCount: number;
  openCommentCount: number;
};

type SpreadManagerProps = {
  locked: boolean;
  allowPdf: boolean;
  projectId: string;
  albumVersionId: string;
  spreads: SpreadManagerSpread[];
};

export function SpreadManager({
  locked,
  allowPdf,
  projectId,
  albumVersionId,
  spreads,
}: SpreadManagerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
  const [replacementFiles, setReplacementFiles] = useState<
    Record<string, string>
  >({});
  const [isDragging, setIsDragging] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const [isUploading, setIsUploading] = useState(false);

  function updateSelectedFiles(files: FileList | null) {
    setSelectedFiles(Array.from(files || []).map((file) => file.name));
  }

  function handleDrop(event: React.DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setIsDragging(false);

    if (!inputRef.current) {
      return;
    }

    inputRef.current.files = event.dataTransfer.files;
    updateSelectedFiles(event.dataTransfer.files);
  }

  return (
    <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
      <Card className="min-w-0">
        <CardHeader className="border-b">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Album design files</CardTitle>
              <CardDescription>
                {locked
                  ? "This version is locked. Create a revision to make changes."
                  : "Reorder or replace the spreads in this proof."}
              </CardDescription>
            </div>
            <Badge variant="outline" className="bg-zinc-50 text-zinc-700">
              {spreads.length} uploaded
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          {spreads.length ? (
            <div className="grid gap-4 md:grid-cols-2">
              {spreads.map((spread, spreadIndex) => (
                <figure
                  key={spread.id}
                  id={`spread-${spread.id}`}
                  className="group min-w-0 overflow-hidden rounded-lg border border-zinc-200 bg-white transition hover:border-zinc-300"
                >
                  <div className="relative flex h-56 items-center justify-center bg-zinc-50 p-3">
                    <Image
                      src={spread.thumbnailUrl}
                      alt={`Spread ${spreadIndex + 1}: ${spread.filename}`}
                      width={spread.width || 1400}
                      height={spread.height || 900}
                      unoptimized
                      priority={spreadIndex === 0}
                      className="max-h-full w-full object-contain"
                    />
                    <div className="absolute left-5 top-5">
                      <Badge className="bg-zinc-950/85 text-white">
                        Spread {spreadIndex + 1}
                      </Badge>
                    </div>
                    {spread.openCommentCount ? (
                      <div className="absolute right-5 top-5">
                        <Badge
                          variant="outline"
                          className="border-amber-200 bg-amber-50 text-amber-800"
                        >
                          {spread.openCommentCount} open
                        </Badge>
                      </div>
                    ) : null}
                  </div>
                  <figcaption className="space-y-3 border-t bg-white p-3 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {spread.filename}
                        </p>
                        <p className="mt-1 text-xs text-zinc-500">
                          {formatBytes(spread.sizeBytes)}
                          {spread.sourcePage
                            ? ` · PDF page ${spread.sourcePage}`
                            : ""}
                        </p>
                      </div>
                      <div className="text-right text-xs text-zinc-500">
                        <p>{spread.commentCount} comments</p>
                        <p>{spread.openCommentCount} open</p>
                      </div>
                    </div>
                    {!locked && (
                      <div className="grid gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex gap-2">
                            <form action={reorderSpreadAction}>
                              <input
                                type="hidden"
                                name="projectId"
                                value={projectId}
                              />
                              <input
                                type="hidden"
                                name="albumVersionId"
                                value={albumVersionId}
                              />
                              <input
                                type="hidden"
                                name="spreadId"
                                value={spread.id}
                              />
                              <input
                                type="hidden"
                                name="direction"
                                value="up"
                              />
                              <Button
                                size="icon"
                                variant="outline"
                                aria-label={`Move ${spread.filename} up`}
                                disabled={spreadIndex === 0}
                              >
                                <ArrowUp
                                  className="size-4"
                                  aria-hidden="true"
                                />
                              </Button>
                            </form>
                            <form action={reorderSpreadAction}>
                              <input
                                type="hidden"
                                name="projectId"
                                value={projectId}
                              />
                              <input
                                type="hidden"
                                name="albumVersionId"
                                value={albumVersionId}
                              />
                              <input
                                type="hidden"
                                name="spreadId"
                                value={spread.id}
                              />
                              <input
                                type="hidden"
                                name="direction"
                                value="down"
                              />
                              <Button
                                size="icon"
                                variant="outline"
                                aria-label={`Move ${spread.filename} down`}
                                disabled={spreadIndex === spreads.length - 1}
                              >
                                <ArrowDown
                                  className="size-4"
                                  aria-hidden="true"
                                />
                              </Button>
                            </form>
                          </div>
                          <form action={deleteSpreadAction}>
                            <input
                              type="hidden"
                              name="projectId"
                              value={projectId}
                            />
                            <input
                              type="hidden"
                              name="albumVersionId"
                              value={albumVersionId}
                            />
                            <input
                              type="hidden"
                              name="spreadId"
                              value={spread.id}
                            />
                            <Button
                              size="icon"
                              variant="destructive"
                              aria-label={`Delete ${spread.filename}`}
                            >
                              <Trash2 className="size-4" aria-hidden="true" />
                            </Button>
                          </form>
                        </div>
                        <form
                          action={async (formData) => {
                            try {
                              const result =
                                await replaceSpreadAction(formData);
                              window.location.assign(result.redirectTo);
                            } catch {
                              setError(
                                "Replacement failed. Check your file and refresh before trying again.",
                              );
                            }
                          }}
                          className="flex min-w-0 gap-2"
                        >
                          <input
                            type="hidden"
                            name="projectId"
                            value={projectId}
                          />
                          <input
                            type="hidden"
                            name="albumVersionId"
                            value={albumVersionId}
                          />
                          <input
                            type="hidden"
                            name="spreadId"
                            value={spread.id}
                          />
                          <Input
                            id={`replacement-${spread.id}`}
                            name="replacement"
                            type="file"
                            accept="image/jpeg,image/png"
                            aria-label={`Replacement file for ${spread.filename}`}
                            className="sr-only"
                            onChange={(event) =>
                              setReplacementFiles((current) => ({
                                ...current,
                                [spread.id]:
                                  event.target.files?.[0]?.name || "",
                              }))
                            }
                          />
                          <Label
                            htmlFor={`replacement-${spread.id}`}
                            className={buttonVariants({
                              variant: "outline",
                              className:
                                "min-w-0 flex-1 cursor-pointer justify-start px-3",
                            })}
                          >
                            <FileUp className="size-4" aria-hidden="true" />
                            <span className="truncate">
                              {replacementFiles[spread.id] ||
                                "Choose replacement"}
                            </span>
                          </Label>
                          <ReplaceButton filename={spread.filename} />
                        </form>
                      </div>
                    )}
                  </figcaption>
                </figure>
              ))}
            </div>
          ) : (
            <div className="flex min-h-64 flex-col items-center justify-center rounded-lg border border-dashed bg-zinc-50 p-8 text-center">
              <FileUp className="size-10 text-zinc-400" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium">
                No album design files uploaded
              </p>
              <p className="mt-1 text-sm text-zinc-500">
                Upload exported JPG or PNG spreads to create a flippable client
                proof.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {!locked && (
        <Card className="xl:sticky xl:top-6 xl:self-start">
          <CardHeader>
            <CardTitle>Upload album design files</CardTitle>
            <CardDescription>
              JPG or PNG, up to 15 MB per spread.{" "}
              {allowPdf && "PDF creates placeholder pages only, up to 15 MB."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-4"
              onSubmit={async (event) => {
                event.preventDefault();
                const files = Array.from(inputRef.current?.files || []);
                if (
                  !files.length ||
                  files.some(
                    (f) =>
                      f.size > 15 * 1024 * 1024 ||
                      f.size === 0 ||
                      ![
                        "image/jpeg",
                        "image/png",
                        ...(allowPdf ? ["application/pdf"] : []),
                      ].includes(f.type),
                  )
                ) {
                  setError("Choose supported files up to 15 MB each.");
                  return;
                }
                setIsUploading(true);
                setError("");
                let done = 0;
                try {
                  for (const file of files) {
                    setProgress(
                      "Uploading " + (done + 1) + " of " + files.length,
                    );
                    const body = new FormData();
                    body.set("projectId", projectId);
                    body.set("albumVersionId", albumVersionId);
                    body.set("spreads", file);
                    await uploadSpreadsAction(body);
                    done++;
                  }
                  if (inputRef.current) inputRef.current.value = "";
                  setSelectedFiles([]);
                } catch {
                  const retry = new DataTransfer();
                  files.slice(done).forEach((f) => retry.items.add(f));
                  if (inputRef.current) inputRef.current.files = retry.files;
                  updateSelectedFiles(retry.files);
                  setError(
                    done +
                      " of " +
                      files.length +
                      " files confirmed. Check the album before retrying the remaining files.",
                  );
                } finally {
                  setIsUploading(false);
                }
              }}
            >
              <input type="hidden" name="projectId" value={projectId} />
              <input
                type="hidden"
                name="albumVersionId"
                value={albumVersionId}
              />
              <Label
                htmlFor={`spreads-${albumVersionId}`}
                className={`flex min-h-48 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed p-6 text-center transition ${
                  isDragging
                    ? "border-teal-500 bg-teal-50"
                    : "border-zinc-300 bg-zinc-50 hover:border-emerald-300 hover:bg-emerald-50/60"
                }`}
                onDragOver={(event) => {
                  event.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
              >
                <div className="flex size-11 items-center justify-center rounded-lg bg-white text-emerald-700 ring-1 ring-zinc-200">
                  <Upload className="size-6" aria-hidden="true" />
                </div>
                <span className="mt-3 text-sm font-medium">
                  Drop your exported spreads here
                </span>
                <span className="mt-1 text-xs text-zinc-500">
                  Each file becomes part of the client flip-through proof.
                </span>
              </Label>
              <Input
                ref={inputRef}
                id={`spreads-${albumVersionId}`}
                name="spreads"
                type="file"
                accept={
                  allowPdf
                    ? "image/jpeg,image/png,application/pdf"
                    : "image/jpeg,image/png"
                }
                disabled={isUploading}
                multiple
                onChange={(event) => updateSelectedFiles(event.target.files)}
              />
              {selectedFiles.length ? (
                <div className="rounded-lg border bg-white p-3 text-sm">
                  <p className="font-medium">Ready to upload</p>
                  <ul className="mt-2 space-y-1 text-zinc-600">
                    {selectedFiles.map((fileName) => (
                      <li key={fileName} className="truncate">
                        {fileName}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {error && (
                <p role="alert" className="text-sm text-red-700">
                  {error}
                </p>
              )}
              {isUploading ? (
                <div className="rounded-lg bg-teal-50 p-3 text-sm text-teal-900">
                  {progress}
                </div>
              ) : null}
              <Button
                className="w-full gap-2"
                disabled={isUploading || !selectedFiles.length}
              >
                <Upload className="size-4" aria-hidden="true" />
                {isUploading ? "Uploading" : "Upload design files"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function ReplaceButton({ filename }: { filename: string }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      variant="outline"
      aria-label={`Replace ${filename}`}
      disabled={pending}
    >
      <RefreshCw
        className={`size-4 ${pending ? "animate-spin" : ""}`}
        aria-hidden="true"
      />
      {pending ? "Saving..." : "Replace"}
    </Button>
  );
}
