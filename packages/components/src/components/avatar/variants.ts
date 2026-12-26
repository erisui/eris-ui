export interface AvatarPerson {
  name: string;
  src?: string;
  seed?: string;
}

export interface AvatarOptions {
  size?: keyof typeof avatarSizes;
  fallback?: "initials" | "blots";
}

export const avatarSizes = {
  xs: { face: "size-6 text-[10px]", overlap: "[--overlap:0.1875rem]" },
  sm: { face: "size-8 text-xs", overlap: "[--overlap:0.25rem]" },
  md: { face: "size-10 text-sm", overlap: "[--overlap:0.3125rem]" },
  lg: { face: "size-12 text-base", overlap: "[--overlap:0.375rem]" },
  xl: { face: "size-16 text-[22px]", overlap: "[--overlap:0.5rem]" },
};

const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });

function firstLetter(word: string) {
  return letters.segment(word).containing(0)?.segment.toUpperCase() ?? "";
}

export function initials(name: string) {
  const words = name.trim().split(/\s+/);
  return firstLetter(words[0]!) + (words.length > 1 ? firstLetter(words.at(-1)!) : "");
}
