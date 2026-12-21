import { preventBodyScroll } from "@zag-js/remove-scroll";
import type { Cleanup } from "./mount";

interface Openable {
  open: boolean;
  setOpen(open: boolean): void;
}

/**
 * Keep a fixed floating panel on its trigger while the page scrolls, as shadcn does.
 * Zag moves a fixed panel only after a scroll event, so on phones it drifts off the trigger.
 * With a mouse the page does not scroll while the panel is open. On touch a finger landing
 * outside the component closes it; touch screens skip the lock because some Android browsers
 * jump or stay frozen when the page's overflow is hidden. A scrolling box the lock does not
 * cover closes the panel when it moves the trigger.
 */
export function stayOnTrigger(
  root: HTMLElement,
  machine: { subscribe(fn: () => void): () => void },
  connect: () => Openable,
): Cleanup {
  const doc = root.ownerDocument;
  let unlock: (() => void) | undefined;
  let anchor: Element | undefined;
  let openedAt: DOMRect | undefined;

  const sync = () => {
    const open = connect().open;
    if (open && !unlock) {
      unlock = matchMedia("(pointer: coarse)").matches ? () => {} : preventBodyScroll(doc);
      // Roots of Menu and Popover are display: contents, so measure the trigger that opened it.
      anchor = root.querySelector('[aria-expanded="true"]') ?? root;
      openedAt = anchor.getBoundingClientRect();
    } else if (!open && unlock) {
      unlock();
      unlock = anchor = openedAt = undefined;
    }
  };
  const closeOnTouchOutside = (event: PointerEvent) => {
    if (unlock && event.pointerType === "touch" && !root.contains(event.target as Node)) connect().setOpen(false);
  };
  const closeIfMoved = () => {
    if (!anchor || !openedAt) return;
    // The phone keyboard scrolls a focused field into view: that is not the user scrolling away.
    if (doc.activeElement?.matches("input, textarea, [contenteditable]")) return;
    const now = anchor.getBoundingClientRect();
    if (Math.abs(now.top - openedAt.top) > 1 || Math.abs(now.left - openedAt.left) > 1) connect().setOpen(false);
  };

  const unsubscribe = machine.subscribe(sync);
  doc.addEventListener("pointerdown", closeOnTouchOutside, true);
  doc.addEventListener("scroll", closeIfMoved, { capture: true, passive: true });
  return () => {
    unsubscribe();
    doc.removeEventListener("pointerdown", closeOnTouchOutside, true);
    doc.removeEventListener("scroll", closeIfMoved, { capture: true });
    unlock?.();
  };
}
