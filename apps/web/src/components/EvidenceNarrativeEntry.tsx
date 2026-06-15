"use client";

export type NarrativeAttachment = {
  id: string;
  fileName: string;
  mimeType?: string | null;
};

export type NarrativeDisplayEntry = {
  scorecardId: string;
  summary: string;
  correctiveAction?: string;
  timeline?: string;
  updatedAt?: string;
  owner: { id: string; name: string };
  canEdit?: boolean;
  attachments?: NarrativeAttachment[];
};

const fmtDate = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: "short" }) : null;

export function NarrativeEntryView({
  entry,
  compact = false,
  onDownloadAttachment
}: {
  entry: NarrativeDisplayEntry;
  compact?: boolean;
  onDownloadAttachment?: (attachment: NarrativeAttachment) => void;
}) {
  const attachments = entry.attachments ?? [];
  const textSize = compact ? "text-xs" : "text-sm";
  const metaSize = compact ? "text-[11px]" : "text-xs";

  return (
    <div className={textSize}>
      <p className={`${metaSize} text-slate-500`}>
        {entry.owner.name}
        {entry.canEdit ? " · Yours" : ""}
        {entry.updatedAt ? ` · ${fmtDate(entry.updatedAt)}` : ""}
      </p>
      <p className={`mt-1 text-slate-800 ${compact ? "" : "whitespace-pre-wrap"}`}>
        <span className="font-medium text-slate-600">Summary:</span> {entry.summary}
      </p>
      {entry.correctiveAction ? (
        <p className={`mt-0.5 ${metaSize} text-slate-600`}>
          <span className="font-medium">Corrective action:</span> {entry.correctiveAction}
        </p>
      ) : null}
      {entry.timeline ? (
        <p className={`mt-0.5 ${metaSize} text-slate-600`}>
          <span className="font-medium">Timeline:</span> {entry.timeline}
        </p>
      ) : null}
      {attachments.length > 0 ? (
        <div className={`mt-1.5 ${metaSize}`}>
          <span className="font-medium text-slate-600">Attachments:</span>
          <ul className="mt-0.5 space-y-0.5">
            {attachments.map((attachment) => (
              <li key={attachment.id}>
                {onDownloadAttachment ? (
                  <button
                    type="button"
                    onClick={() => onDownloadAttachment(attachment)}
                    className="font-medium text-indigo-700 hover:underline"
                  >
                    {attachment.fileName}
                  </button>
                ) : (
                  <span className="font-medium text-slate-800">{attachment.fileName}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** Group artifacts by scorecard for narrative rows. */
export function attachmentsForScorecard<T extends { scorecardId: string; id: string; fileName: string; mimeType?: string | null }>(
  artifacts: T[],
  scorecardId: string
): NarrativeAttachment[] {
  return artifacts
    .filter((artifact) => artifact.scorecardId === scorecardId)
    .map((artifact) => ({
      id: artifact.id,
      fileName: artifact.fileName,
      mimeType: artifact.mimeType
    }));
}
