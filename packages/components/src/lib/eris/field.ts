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
