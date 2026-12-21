export const MODIFIER_KEYS = {
  altKey: "Alt",
  ctrlKey: "Ctrl",
  metaKey: "Meta",
  shiftKey: "Shift",
} as const;

export type ModifierKey = keyof typeof MODIFIER_KEYS;

const MODIFIER_LIST = Object.keys(MODIFIER_KEYS) as ModifierKey[];

export function formatHotkey(keys: string[]): string {
  return keys
    .map((key) =>
      Object.hasOwn(MODIFIER_KEYS, key)
        ? MODIFIER_KEYS[key as ModifierKey]
        : key.replace(/^(?:Key|Digit)/, ""),
    )
    .join("+");
}

export function matchesHotkey(event: KeyboardEvent, hotkey: string[]): boolean {
  if (event.isComposing || hotkey.length === 0) return false;
  for (const mod of MODIFIER_LIST) {
    if (event[mod] !== hotkey.includes(mod)) return false;
  }
  const keys = hotkey.filter((key) => !Object.hasOwn(MODIFIER_KEYS, key));
  return keys.length > 0 && keys.every((key) => event.code === key);
}
