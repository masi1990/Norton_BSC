export const CONFLICT_REFRESH_MESSAGE =
  "This record was updated elsewhere. Refresh the page and try again.";

export const isOptimisticLockError = (error: unknown): boolean => {
  if (!error || typeof error !== "object") return false;
  const candidate = error as { status?: number; code?: string; message?: string };
  return (
    candidate.code === "OPTIMISTIC_LOCK" ||
    (candidate.status === 409 &&
      typeof candidate.message === "string" &&
      candidate.message.toLowerCase().includes("updated elsewhere"))
  );
};
