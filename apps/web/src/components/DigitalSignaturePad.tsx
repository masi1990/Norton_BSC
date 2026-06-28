"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Props = {
  disabled?: boolean;
  onChange?: (dataUrl: string | null) => void;
  className?: string;
};

export function DigitalSignaturePad({ disabled = false, onChange, className }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const hasInkRef = useRef(false);
  const [hasInk, setHasInk] = useState(false);

  const getPoint = useCallback((event: PointerEvent | React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY
    };
  }, []);

  const emitChange = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    onChange?.(hasInkRef.current ? canvas.toDataURL("image/png") : null);
  }, [onChange]);

  const clear = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasInkRef.current = false;
    setHasInk(false);
    onChange?.(null);
  }, [onChange]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0f172a";
  }, []);

  const startDrawing = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const point = getPoint(event);
    if (!canvas || !ctx || !point) return;
    drawingRef.current = true;
    canvas.setPointerCapture(event.pointerId);
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
  };

  const draw = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || disabled) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const point = getPoint(event);
    if (!ctx || !point) return;
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    if (!hasInkRef.current) {
      hasInkRef.current = true;
      setHasInk(true);
    }
  };

  const stopDrawing = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas?.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    emitChange();
  };

  return (
    <div className={className}>
      <div className="rounded-lg border border-slate-300 bg-white">
        <canvas
          ref={canvasRef}
          width={560}
          height={160}
          className={`h-40 w-full touch-none ${disabled ? "cursor-not-allowed opacity-60" : "cursor-crosshair"}`}
          aria-label="Digital signature pad"
          onPointerDown={startDrawing}
          onPointerMove={draw}
          onPointerUp={stopDrawing}
          onPointerLeave={stopDrawing}
        />
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-600">
        <span>Sign above with your mouse or finger.</span>
        <button
          type="button"
          data-no-print
          onClick={clear}
          disabled={disabled || !hasInk}
          className="rounded border border-slate-300 px-2 py-1 text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Clear
        </button>
      </div>
    </div>
  );
}

export function SignatureImage({
  dataUrl,
  signedName,
  className
}: {
  dataUrl?: string | null;
  signedName?: string | null;
  className?: string;
}) {
  if (dataUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={dataUrl} alt={`Signature of ${signedName ?? "employee"}`} className={className ?? "h-16 max-w-xs"} />
    );
  }
  if (signedName) {
    return <p className={`font-serif text-2xl italic text-slate-800 ${className ?? ""}`}>{signedName}</p>;
  }
  return <p className="text-sm text-slate-500">—</p>;
}

export const formatSignatureDate = (iso: string | null | undefined) => {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
};

export type IndividualCardSignatureRecord = {
  id: string;
  userId: string;
  fiscalYearId: string;
  signatureScope?: "Plan" | "MidYearModerated" | "YearEndModerated";
  signatureScopeLabel?: string;
  reviewPhase?: "MidYear" | "YearEnd" | null;
  status: "PendingEmployee" | "EmployeeSigned" | "ManagerApproved" | "CeoApproved" | "ReturnedForAmendments";
  employeeSignedAt: string | null;
  employeeSignedName: string | null;
  departmentName: string | null;
  signatureData: string | null;
  managerApprovedAt: string | null;
  managerApprovedBy: { id: string; name: string } | null;
  ceoApprovedAt: string | null;
  ceoApprovedBy: { id: string; name: string } | null;
  amendmentComments?: string | null;
  amendmentRequestedAt?: string | null;
  amendmentRequestedBy?: { id: string; name: string } | null;
  amendmentReturnStatus?: IndividualCardSignatureRecord["status"] | null;
  amendmentAddressedAt?: string | null;
  canSign?: boolean;
  canResubmit?: boolean;
  canManagerApprove?: boolean;
  canCeoApprove?: boolean;
  canReturnForAmendments?: boolean;
  canCloseAndApprove?: boolean;
};

export const signatureStatusLabel: Record<IndividualCardSignatureRecord["status"], string> = {
  PendingEmployee: "Awaiting employee signature",
  EmployeeSigned: "Signed — pending manager approval",
  ManagerApproved: "Manager approved — pending CEO approval",
  CeoApproved: "Fully approved",
  ReturnedForAmendments: "Returned for amendments"
};

export const signatureStatusTone: Record<IndividualCardSignatureRecord["status"], string> = {
  PendingEmployee: "border-amber-200 bg-amber-50 text-amber-950",
  EmployeeSigned: "border-sky-200 bg-sky-50 text-sky-950",
  ManagerApproved: "border-indigo-200 bg-indigo-50 text-indigo-950",
  CeoApproved: "border-emerald-200 bg-emerald-50 text-emerald-950",
  ReturnedForAmendments: "border-rose-200 bg-rose-50 text-rose-950"
};
