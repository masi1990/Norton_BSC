"use client";

import { useSyncExternalStore, useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";

type ModalOverlayProps = {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  className?: string;
  zIndexClass?: string;
  ariaLabel?: string;
};

/**
 * Full-screen modal backdrop portaled to document.body so it cannot be trapped
 * under main-content stacking contexts (which would block tabs while leaving
 * the sidebar partially interactive).
 */
export function ModalOverlay({
  open,
  onClose,
  children,
  className = "",
  zIndexClass = "z-[100]",
  ariaLabel
}: ModalOverlayProps) {
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open || !mounted) return null;

  return createPortal(
    <div
      className={`fixed inset-0 flex items-center justify-center bg-slate-900/40 p-4 ${zIndexClass} ${className}`.trim()}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      onClick={onClose}
    >
      {children}
    </div>,
    document.body
  );
}
