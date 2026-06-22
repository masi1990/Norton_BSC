"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { apiJson } from "@/lib/api";

export type PreliminaryReviewComment = {
  id: string;
  comment: string;
  createdAt: string;
  author: { id: string; name: string; role: string | null };
};

export type PreliminaryReview = {
  id: string;
  scorecardId: string;
  comment: string;
  status: "Open" | "Closed";
  createdAt: string;
  updatedAt: string;
  author: { id: string; name: string; role: string | null };
  canEdit: boolean;
  canComment: boolean;
  scorecard: {
    ownerId: string;
    ownerName: string;
    department: string;
    kpiTitle: string;
    fiscalYearId: string;
  };
  comments: PreliminaryReviewComment[];
};

type HistoryEntry = {
  id: string;
  action: string;
  actorName: string | null;
  actorRole: string | null;
  before: unknown;
  after: unknown;
  createdAt: string;
};

const HISTORY_ACTION_LABEL: Record<string, string> = {
  create: "Created review",
  update: "Updated comment",
  close: "Closed review",
  reopen: "Reopened review",
  comment: "Added a comment"
};

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  });

export function ReviewStatusPill({ status }: { status: "Open" | "Closed" }) {
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
        status === "Open" ? "bg-amber-100 text-amber-900" : "bg-slate-200 text-slate-700"
      }`}
    >
      {status}
    </span>
  );
}

function HistoryList({ reviewId }: { reviewId: string }) {
  const [items, setItems] = useState<HistoryEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiJson<{ items: HistoryEntry[] }>(`/api/preliminary-reviews/${reviewId}/history`)
      .then((data) => {
        if (active) setItems(data.items);
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : "Failed to load history");
      });
    return () => {
      active = false;
    };
  }, [reviewId]);

  if (error) return <p className="mt-2 text-xs text-rose-600">{error}</p>;
  if (!items) return <p className="mt-2 text-xs text-slate-500">Loading history…</p>;
  if (items.length === 0) return <p className="mt-2 text-xs text-slate-500">No history yet.</p>;

  return (
    <ul className="mt-2 space-y-1 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
      {items.map((entry) => (
        <li key={entry.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <span>
            <span className="font-medium text-slate-800">
              {HISTORY_ACTION_LABEL[entry.action] ?? entry.action}
            </span>
            {entry.actorName ? <span> — {entry.actorName}</span> : null}
            {entry.actorRole ? <span className="text-slate-400"> ({entry.actorRole})</span> : null}
          </span>
          <span className="shrink-0 tabular-nums text-slate-400">{fmtDateTime(entry.createdAt)}</span>
        </li>
      ))}
    </ul>
  );
}

function ReviewCard({
  review,
  onChanged
}: {
  review: PreliminaryReview;
  onChanged: (updated: PreliminaryReview) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(review.comment);
  const [commentDraft, setCommentDraft] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const patchReview = async (body: { comment?: string; status?: "Open" | "Closed" }) => {
    setBusy(true);
    setError(null);
    try {
      const updated = await apiJson<PreliminaryReview>(`/api/preliminary-reviews/${review.id}`, {
        method: "PATCH",
        body: JSON.stringify(body)
      });
      onChanged(updated);
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to update review");
    } finally {
      setBusy(false);
    }
  };

  const addComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!commentDraft.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiJson<PreliminaryReview>(
        `/api/preliminary-reviews/${review.id}/comments`,
        { method: "POST", body: JSON.stringify({ comment: commentDraft.trim() }) }
      );
      onChanged(updated);
      setCommentDraft("");
    } catch (e2) {
      setError(e2 instanceof Error ? e2.message : "Failed to add comment");
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-lg border border-slate-200 bg-white p-3 text-sm shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-slate-900">{review.author.name}</span>
          {review.author.role ? (
            <span className="text-xs text-slate-500">{review.author.role}</span>
          ) : null}
          <ReviewStatusPill status={review.status} />
        </div>
        <span className="text-xs tabular-nums text-slate-400">{fmtDateTime(review.createdAt)}</span>
      </div>

      {editing ? (
        <div className="mt-2 space-y-2">
          <textarea
            className="w-full rounded border border-slate-300 p-2 text-sm"
            rows={3}
            value={editDraft}
            onChange={(e) => setEditDraft(e.target.value)}
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy || editDraft.trim().length < 3}
              onClick={() => void patchReview({ comment: editDraft.trim() })}
              className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50"
            >
              Save
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setEditDraft(review.comment);
              }}
              className="rounded border border-slate-300 px-2.5 py-1 text-xs"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-2 whitespace-pre-wrap text-slate-800">{review.comment}</p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
        {review.canEdit && !editing ? (
          <button
            type="button"
            onClick={() => {
              setEditing(true);
              setEditDraft(review.comment);
            }}
            className="font-medium text-blue-700 hover:underline"
          >
            Edit
          </button>
        ) : null}
        {review.canEdit ? (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void patchReview({ status: review.status === "Open" ? "Closed" : "Open" })
            }
            className="font-medium text-slate-600 hover:underline disabled:opacity-50"
          >
            {review.status === "Open" ? "Close review" : "Reopen review"}
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => setShowHistory((v) => !v)}
          className="text-slate-500 hover:underline"
        >
          {showHistory ? "Hide history" : "View history"}
        </button>
      </div>

      {showHistory ? <HistoryList reviewId={review.id} /> : null}

      {review.comments.length > 0 ? (
        <ul className="mt-3 space-y-2 border-l-2 border-slate-100 pl-3">
          {review.comments.map((entry) => (
            <li key={entry.id} className="text-xs">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-medium text-slate-800">
                  {entry.author.name}
                  {entry.author.role ? (
                    <span className="ml-1 font-normal text-slate-400">({entry.author.role})</span>
                  ) : null}
                </span>
                <span className="tabular-nums text-slate-400">{fmtDateTime(entry.createdAt)}</span>
              </div>
              <p className="mt-0.5 whitespace-pre-wrap text-slate-700">{entry.comment}</p>
            </li>
          ))}
        </ul>
      ) : null}

      {review.canComment && review.status === "Open" ? (
        <form onSubmit={addComment} className="mt-3 flex items-start gap-2">
          <input
            type="text"
            className="min-w-0 flex-1 rounded border border-slate-300 px-2 py-1.5 text-xs"
            placeholder="Add a comment / respond…"
            value={commentDraft}
            onChange={(e) => setCommentDraft(e.target.value)}
          />
          <button
            type="submit"
            disabled={busy || !commentDraft.trim()}
            className="shrink-0 rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-50"
          >
            Comment
          </button>
        </form>
      ) : null}

      {error ? <p className="mt-2 text-xs text-rose-600">{error}</p> : null}
    </li>
  );
}

/**
 * Preliminary review thread for one scorecard.
 *
 * - `manager` mode: shows every manager's reviews; the viewer can create new
 *   reviews and edit/close only their own (enforced server-side too).
 * - `owner` mode: the employee sees reviews on their own scorecard and can
 *   respond with comments.
 */
export function PreliminaryReviewPanel({
  scorecardId,
  mode,
  onReviewsChanged
}: {
  scorecardId: string;
  mode: "manager" | "owner";
  /** Notified whenever the review list for this scorecard changes (load, create, update). */
  onReviewsChanged?: (scorecardId: string, reviews: PreliminaryReview[]) => void;
}) {
  const [reviews, setReviews] = useState<PreliminaryReview[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [createDraft, setCreateDraft] = useState("");
  const [creating, setCreating] = useState(false);
  const onReviewsChangedRef = useRef(onReviewsChanged);

  useEffect(() => {
    onReviewsChangedRef.current = onReviewsChanged;
  }, [onReviewsChanged]);

  useEffect(() => {
    if (reviews !== null) {
      onReviewsChangedRef.current?.(scorecardId, reviews);
    }
  }, [reviews, scorecardId]);

  const load = useCallback(async () => {
    setError(null);
    setReviews(null);
    try {
      const data = await apiJson<{ items: PreliminaryReview[] }>(
        `/api/preliminary-reviews?scorecardId=${encodeURIComponent(scorecardId)}`
      );
      setReviews(data.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load reviews");
      setReviews([]);
    }
  }, [scorecardId]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  const createReview = async (e: FormEvent) => {
    e.preventDefault();
    if (createDraft.trim().length < 3) return;
    setCreating(true);
    setError(null);
    try {
      const created = await apiJson<PreliminaryReview>(
        `/api/scorecards/${scorecardId}/preliminary-reviews`,
        { method: "POST", body: JSON.stringify({ comment: createDraft.trim() }) }
      );
      setReviews((prev) => [created, ...(prev ?? [])]);
      setCreateDraft("");
    } catch (e2) {
      setError(e2 instanceof Error ? e2.message : "Failed to create review");
    } finally {
      setCreating(false);
    }
  };

  const replaceReview = (updated: PreliminaryReview) => {
    setReviews((reviews ?? []).map((r) => (r.id === updated.id ? updated : r)));
  };

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-900">
          Preliminary reviews{reviews ? ` (${reviews.length})` : ""}
        </h4>
        <span className="text-xs text-slate-500">
          Optional feedback / clarification — does not change the scorecard status.
        </span>
      </div>

      {mode === "manager" ? (
        <form onSubmit={createReview} className="space-y-2">
          <textarea
            className="w-full rounded border border-slate-300 p-2 text-sm"
            rows={2}
            placeholder="e.g. Align your performance evidence with your colleague before moderation…"
            value={createDraft}
            onChange={(e) => setCreateDraft(e.target.value)}
          />
          <button
            type="submit"
            disabled={creating || createDraft.trim().length < 3}
            className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
          >
            {creating ? "Adding…" : "Add preliminary review"}
          </button>
        </form>
      ) : null}

      {error ? <p className="text-xs text-rose-600">{error}</p> : null}
      {!reviews ? <p className="text-xs text-slate-500">Loading reviews…</p> : null}
      {reviews && reviews.length === 0 ? (
        <p className="text-xs text-slate-500">
          {mode === "manager"
            ? "No preliminary reviews yet on this scorecard."
            : "No feedback from your manager yet on this line."}
        </p>
      ) : null}
      {reviews && reviews.length > 0 ? (
        <ul className="space-y-2">
          {reviews.map((review) => (
            <ReviewCard key={review.id} review={review} onChanged={replaceReview} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}
