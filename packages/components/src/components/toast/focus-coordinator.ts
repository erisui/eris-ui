import { matchesHotkey } from "./hotkey";
import type { ToastItemEntry } from "./toast-item";
import type { ToastGroupAdapter } from "./zag-adapter";

const TABBABLE_SELECTOR =
  '[data-part="root"][data-state="open"], [data-part="root"][data-state="open"] :is(button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"]))';

function isRendered(el: Element | null | undefined): el is HTMLElement {
  if (!(el instanceof HTMLElement) || !el.isConnected) return false;
  if (el.matches(":disabled") || el.closest("[inert]")) return false;
  return el.checkVisibility?.({ visibilityProperty: true }) ?? el.getClientRects().length > 0;
}

/** True when focus can genuinely land on the element right now. */
function canFocus(el: Element | null | undefined): el is HTMLElement {
  if (!isRendered(el)) return false;
  if (el === document.body || el === document.documentElement) return false;
  return el.tabIndex >= 0 || el.hasAttribute("tabindex");
}

/** Move focus to a fallback landmark when the origin element is gone, without leaving tabindex behind. */
function focusFallback(root: HTMLElement): boolean {
  const candidates = [
    root.isConnected ? root.parentElement?.closest<HTMLElement>("[tabindex], main, [role='main']") : null,
    document.querySelector<HTMLElement>("main, [role='main']"),
  ];
  for (const el of candidates) {
    if (!isRendered(el) || el === document.body || el === document.documentElement) continue;
    if (!el.hasAttribute("tabindex")) {
      el.tabIndex = -1;
      el.addEventListener("blur", () => el.removeAttribute("tabindex"), { once: true });
    }
    el.focus({ preventScroll: true });
    return true;
  }
  return false;
}

/** True when a modal dialog is currently visible and owns the focus trap. */
function hasOpenModal(): boolean {
  for (const dialog of document.querySelectorAll<HTMLElement>(
    '[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]',
  )) {
    if (!dialog.hidden && isRendered(dialog)) return true;
  }
  return false;
}

export interface FocusCoordinatorOptions {
  root: HTMLElement;
  groupEl: HTMLElement;
  hotkey: string[];
  group: ToastGroupAdapter;
  dismissToast: (id: string) => void;
  findEntryByEl: (el: HTMLElement) => ToastItemEntry | undefined;
  isDisposed: () => boolean;
}

/**
 * Coordinates hotkey entry, Escape dismissal, Tab boundary exit, action/close keyboard activation,
 * and focus restoration for a single `<Toaster />` region.
 */
export function createFocusCoordinator({
  root,
  groupEl,
  hotkey,
  group,
  dismissToast,
  findEntryByEl,
  isDisposed,
}: FocusCoordinatorOptions) {
  let focusedViaHotkey = false;
  let pointerDownOutside = false;
  let pointerResetTimer: number | undefined;
  let inActionClick = false;
  let restoringFocus = false;

  const clearHotkeyRings = () => {
    groupEl.querySelectorAll<HTMLElement>("[data-hotkey-focus]").forEach((node) => {
      delete node.dataset.hotkeyFocus;
    });
  };

  const focusToast = (el: HTMLElement, showRing: boolean) => {
    clearHotkeyRings();
    if (showRing) el.dataset.hotkeyFocus = "";
    el.focus({ preventScroll: true });
  };

  const openToastEls = (): HTMLElement[] => [
    ...groupEl.querySelectorAll<HTMLElement>('[data-part="root"][data-state="open"]:not([data-overflow])'),
  ];

  const firstOpenToast = (): HTMLElement | null => openToastEls()[0] ?? null;

  const nextOpenToast = (current: HTMLElement): HTMLElement | null => {
    const all = [...groupEl.querySelectorAll<HTMLElement>('[data-part="root"]')];
    const index = all.indexOf(current);
    if (index === -1) return firstOpenToast();
    const isReachable = (el: HTMLElement | undefined): el is HTMLElement =>
      Boolean(el && el.dataset.state === "open" && !("overflow" in el.dataset));
    for (let i = index + 1; i < all.length; i += 1) {
      if (isReachable(all[i])) return all[i]!;
    }
    for (let i = index - 1; i >= 0; i -= 1) {
      if (isReachable(all[i])) return all[i]!;
    }
    return null;
  };

  const tabbablesInGroup = (): HTMLElement[] =>
    [...groupEl.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR)].filter(canFocus);

  const restoreOriginFocus = () => {
    const last = group.getLastFocusedEl();
    focusedViaHotkey = false;
    clearHotkeyRings();
    // Clear Zag's ref before focusing so REGION.BLUR and clearPointerWithin do not double-focus.
    group.setLastFocusedEl(null);
    restoringFocus = true;
    try {
      if (canFocus(last)) {
        last.focus({ preventScroll: true });
      } else if (!focusFallback(root)) {
        (document.activeElement as HTMLElement | null)?.blur?.();
      }
    } finally {
      restoringFocus = false;
    }
  };

  const handoffFocusFromToast = (toastEl: HTMLElement, showRing: boolean) => {
    const next = nextOpenToast(toastEl);
    if (next) {
      focusToast(next, showRing);
    } else {
      restoreOriginFocus();
    }
  };

  // Capture-phase window listener runs before Zag's document-level escape-keydown (Popover/Menu)
  // and handles our exact-modifier hotkey.
  const onWindowKeyDown = (event: KeyboardEvent) => {
    pointerDownOutside = false;

    if (event.key === "Escape" && groupEl.contains(document.activeElement)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const active = document.activeElement as HTMLElement | null;
      const focusedToast = active?.closest<HTMLElement>('[data-part="root"][data-state="open"]');
      if (focusedToast) {
        const showRing = Boolean(focusedToast.dataset.hotkeyFocus) || focusedViaHotkey;
        const entry = findEntryByEl(focusedToast);
        if (entry) {
          handoffFocusFromToast(focusedToast, showRing);
          dismissToast(entry.id);
        }
      } else if (active === groupEl) {
        restoreOriginFocus();
      }
      return;
    }

    if (!matchesHotkey(event, hotkey)) return;
    if (hasOpenModal() || groupEl.closest('[aria-hidden="true"], [inert]')) return;
    if (!firstOpenToast()) return;

    event.preventDefault();
    event.stopImmediatePropagation();
    focusedViaHotkey = true;
    group.sendHotkey();
  };

  const onDocPointerDown = (event: PointerEvent) => {
    clearHotkeyRings();
    if (pointerResetTimer !== undefined) {
      window.clearTimeout(pointerResetTimer);
      pointerResetTimer = undefined;
    }
    pointerDownOutside = !groupEl.contains(event.target as Node);
  };

  const schedulePointerReset = () => {
    if (pointerResetTimer !== undefined) window.clearTimeout(pointerResetTimer);
    // Defer past compatibility focusout on touch devices.
    pointerResetTimer = window.setTimeout(() => {
      pointerDownOutside = false;
      pointerResetTimer = undefined;
    }, 0);
  };

  // When the hotkey focuses the 0x0 fixed region, wait for Zag's queued REGION.FOCUS
  // microtask to record lastFocusedEl, then hand focus straight to the frontmost open toast
  // so keyboard users immediately see a focus ring and can press Escape to dismiss it.
  const onGroupFocus = () => {
    if (document.activeElement !== groupEl) return;
    queueMicrotask(() => {
      if (isDisposed()) return;
      queueMicrotask(() => {
        if (isDisposed()) return;
        if (document.activeElement !== groupEl) {
          if (!groupEl.contains(document.activeElement)) focusedViaHotkey = false;
          return;
        }
        const first = firstOpenToast();
        if (first) {
          focusToast(first, focusedViaHotkey);
        } else {
          focusedViaHotkey = false;
          groupEl.blur();
        }
      });
    });
  };

  // Intercept boundary Tab / Shift+Tab when entered via hotkey so the browser never ejects
  // focus into browser chrome when <Toaster /> sits at the end (or start) of the document.
  const onGroupKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Tab" || !focusedViaHotkey) return;
    const tabbables = tabbablesInGroup();
    if (tabbables.length === 0) return;
    const active = document.activeElement as HTMLElement | null;
    const atStart = event.shiftKey && (active === tabbables[0] || active === groupEl);
    const atEnd = !event.shiftKey && active === tabbables[tabbables.length - 1];
    if (!atStart && !atEnd) return;
    event.preventDefault();
    restoreOriginFocus();
  };

  // Own keyboard Close and Action activations before Zag's bubble-phase click runs, so
  // focus handoff happens before dismissing (avoiding a race with Zag's TOAST.DISMISS) and
  // intentional focus moves inside action.onClick() are never yanked back.
  const onGroupClickCapture = (event: MouseEvent) => {
    const target = event.target as Element | null;
    const actionBtn = target?.closest<HTMLElement>('[data-part="action-trigger"]');
    if (actionBtn) {
      const toastEl = actionBtn.closest<HTMLElement>('[data-part="root"][data-state="open"]');
      const entry = toastEl ? findEntryByEl(toastEl) : undefined;
      if (!toastEl || !entry) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const keyboard = event.detail === 0 || focusedViaHotkey;
      inActionClick = true;
      try {
        entry.runAction();
      } finally {
        queueMicrotask(() => {
          inActionClick = false;
        });
      }
      if (toastEl.contains(document.activeElement)) {
        if (keyboard) handoffFocusFromToast(toastEl, focusedViaHotkey);
      } else {
        focusedViaHotkey = false;
        group.setLastFocusedEl(null);
      }
      dismissToast(entry.id);
      return;
    }

    const closeBtn = target?.closest<HTMLElement>('[data-part="close-trigger"]');
    if (closeBtn && (event.detail === 0 || focusedViaHotkey)) {
      const toastEl = closeBtn.closest<HTMLElement>('[data-part="root"][data-state="open"]');
      const entry = toastEl ? findEntryByEl(toastEl) : undefined;
      if (!toastEl || !entry) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      handoffFocusFromToast(toastEl, focusedViaHotkey);
      dismissToast(entry.id);
    }
  };

  // Prevent Zag's REGION.BLUR from creating a Tab trap, yanking focus away from a pointer click,
  // overriding action.onClick() focus moves, or leaving a stale ref for a later mouseleave.
  const onGroupFocusOutCapture = (event: FocusEvent) => {
    const nextTarget = event.relatedTarget as Node | null;
    if (nextTarget && groupEl.contains(nextTarget)) return;

    const hadHotkeyFocus = focusedViaHotkey;
    focusedViaHotkey = false;
    clearHotkeyRings();

    if (restoringFocus || inActionClick || pointerDownOutside || !hadHotkeyFocus || group.isPointerWithin()) {
      group.setLastFocusedEl(null);
      return;
    }

    const last = group.getLastFocusedEl();
    if (last && !canFocus(last)) {
      group.setLastFocusedEl(null);
      queueMicrotask(() => {
        if (isDisposed()) return;
        if (!groupEl.contains(document.activeElement)) focusFallback(root);
      });
    }
  };

  window.addEventListener("keydown", onWindowKeyDown, true);
  document.addEventListener("pointerdown", onDocPointerDown, true);
  document.addEventListener("pointerup", schedulePointerReset, true);
  document.addEventListener("pointercancel", schedulePointerReset, true);
  groupEl.addEventListener("focus", onGroupFocus);
  groupEl.addEventListener("keydown", onGroupKeyDown, true);
  groupEl.addEventListener("click", onGroupClickCapture, true);
  groupEl.addEventListener("focusout", onGroupFocusOutCapture, true);

  return {
    isFocusedViaHotkey: () => focusedViaHotkey,
    clearHotkeyFocus: () => {
      focusedViaHotkey = false;
    },
    handoffFocusFromToast,
    destroy: () => {
      if (pointerResetTimer !== undefined) window.clearTimeout(pointerResetTimer);
      window.removeEventListener("keydown", onWindowKeyDown, true);
      document.removeEventListener("pointerdown", onDocPointerDown, true);
      document.removeEventListener("pointerup", schedulePointerReset, true);
      document.removeEventListener("pointercancel", schedulePointerReset, true);
      groupEl.removeEventListener("focus", onGroupFocus);
      groupEl.removeEventListener("keydown", onGroupKeyDown, true);
      groupEl.removeEventListener("click", onGroupClickCapture, true);
      groupEl.removeEventListener("focusout", onGroupFocusOutCapture, true);
    },
  };
}
