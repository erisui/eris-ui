import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Merge class names, letting later Tailwind classes win over earlier ones. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Unique, stable-enough id for a component instance rendered on the server. */
export function uid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Ids and invalid state for a field's hint and error. aria-describedby lists your
 * own ids first, then the hint and error in the order they are shown.
 */
export function fieldMessages(
  id: string,
  {
    description,
    error,
    invalid = false,
    describedBy,
  }: { description?: string; error?: string; invalid?: boolean; describedBy?: string | null },
) {
  const descriptionId = `${id}-description`;
  const errorId = `${id}-error`;
  return {
    isInvalid: invalid || Boolean(error),
    descriptionId,
    errorId,
    describedBy:
      [describedBy, description && descriptionId, error && errorId].filter(Boolean).join(" ") || undefined,
  };
}
