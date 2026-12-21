import * as zagToast from "@zag-js/toast";
import { VanillaMachine, normalizeProps, spreadProps } from "@zag-js/vanilla";
import { part, type Cleanup } from "@/lib/eris/mount";

export type ToastPosition =
  "top-left" | "top-center" | "top-right" | "bottom-left" | "bottom-center" | "bottom-right";
export type ToastType = zagToast.Type;
export type ToastOptions = zagToast.Options<string>;
export type ToastPromiseOptions<T = unknown> = zagToast.PromiseOptions<T, string>;
export type ToastActionOptions = zagToast.ActionOptions;
export type ToastStatusChangeDetails = zagToast.StatusChangeDetails;

export type ToastInput = string | ToastOptions;
export type ToastExtraOptions = Omit<ToastOptions, "title">;

export interface ToastCallable {
  (title: string, options?: ToastExtraOptions): string;
  (options: ToastOptions): string;
}

export interface ToastController extends ToastCallable {
  create: ToastCallable;
  success: ToastCallable;
  error: ToastCallable;
  warning: ToastCallable;
  info: ToastCallable;
  loading: ToastCallable;
  promise: <T>(
    promise: Promise<T> | (() => Promise<T>),
    options: ToastPromiseOptions<T>,
    shared?: Omit<ToastOptions, "type">,
  ) => { id: string | undefined; unwrap: () => Promise<T> } | undefined;
  update: (
    id: string,
    data: Partial<ToastOptions> | ((prev: Partial<ToastOptions>) => Partial<ToastOptions>),
  ) => string;
  dismiss: (id?: string) => void;
  remove: (id?: string) => void;
  pause: (id?: string) => void;
  resume: (id?: string) => void;
  isVisible: (id: string) => boolean;
  isDismissed: (id: string) => boolean;
  expand: () => void;
  collapse: () => void;
  /** Move the toaster, open toasts included, to another corner or edge. */
  setPosition: (position: ToastPosition) => void;
}

const POSITION_TO_PLACEMENT: Record<ToastPosition, zagToast.Placement> = {
  "top-left": "top-start",
  "top-center": "top",
  "top-right": "top-end",
  "bottom-left": "bottom-start",
  "bottom-center": "bottom",
  "bottom-right": "bottom-end",
};

const MODIFIER_KEYS = {
  altKey: "Alt",
  ctrlKey: "Ctrl",
  metaKey: "Meta",
  shiftKey: "Shift",
} as const;

type ModifierKey = keyof typeof MODIFIER_KEYS;
const MODIFIER_LIST = Object.keys(MODIFIER_KEYS) as ModifierKey[];

// Sentinel passed to Zag's store so its loose trackHotKeyPress never fires on extra modifiers,
// while a modal dialog is open, or while the last toast is dismissing. Never pass [], because
// [].every(...) is true for every keydown.
const DISABLED_ZAG_HOTKEY = ["__eris_disabled__"];

const TABBABLE_SELECTOR =
  '[data-part="root"][data-state="open"], [data-part="root"][data-state="open"] :is(button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"]))';

interface ToasterInstance {
  store: zagToast.Store<string>;
  setPosition: (position: ToastPosition) => void;
}

const toasters = new Map<string, ToasterInstance>();
const mountedIds: string[] = [];

function resolveInstance(id?: string): ToasterInstance | undefined {
  if (id) return toasters.get(id);
  const defaultInstance = toasters.get("default");
  if (defaultInstance) return defaultInstance;
  const firstId = mountedIds[0];
  return firstId ? toasters.get(firstId) : undefined;
}

function normalizeToastArgs(input: ToastInput, options?: ToastExtraOptions): ToastOptions {
  return typeof input === "string" ? { ...options, title: input } : input;
}

function makeController(targetId?: string): ToastController {
  const store = () => resolveInstance(targetId)?.store;

  const create: ToastCallable = (input: ToastInput, options?: ToastExtraOptions) =>
    store()?.create(normalizeToastArgs(input, options)) ?? "";

  const typed =
    (type: ToastType): ToastCallable =>
    (input: ToastInput, options?: ToastExtraOptions) =>
      store()?.create({ ...normalizeToastArgs(input, options), type }) ?? "";

  return Object.assign(create, {
    create,
    success: typed("success"),
    error: typed("error"),
    warning: typed("warning"),
    info: typed("info"),
    loading: typed("loading"),
    promise: <T>(
      promise: Promise<T> | (() => Promise<T>),
      options: ToastPromiseOptions<T>,
      shared?: Omit<ToastOptions, "type">,
    ) => store()?.promise(promise, options, shared),
    update: (
      id: string,
      data: Partial<ToastOptions> | ((prev: Partial<ToastOptions>) => Partial<ToastOptions>),
    ) => store()?.update(id, data) ?? id,
    dismiss: (id?: string) => store()?.dismiss(id),
    remove: (id?: string) => store()?.remove(id),
    pause: (id?: string) => store()?.pause(id),
    resume: (id?: string) => store()?.resume(id),
    isVisible: (id: string) => store()?.isVisible(id) ?? false,
    isDismissed: (id: string) => store()?.isDismissed(id) ?? false,
    expand: () => store()?.expand(),
    collapse: () => store()?.collapse(),
    setPosition: (position: ToastPosition) => resolveInstance(targetId)?.setPosition(position),
  });
}

/** Imperative API for the default `<Toaster />` on the page. Use `toast.for(id)` for a named one. */
export const toast: ToastController & { for: (id: string) => ToastController } = Object.assign(
  makeController(),
  { for: (id: string) => makeController(id) },
);

/** Return the underlying Zag toast store for a mounted `<Toaster id="..." />`, if present. */
export function getToaster(id?: string): zagToast.Store<string> | undefined {
  return resolveInstance(id)?.store;
}

function formatHotkey(keys: string[]): string {
  return keys
    .map((key) =>
      key in MODIFIER_KEYS ? MODIFIER_KEYS[key as ModifierKey] : key.replace(/^(?:Key|Digit)/, ""),
    )
    .join("+");
}

function matchesHotkey(event: KeyboardEvent, hotkey: string[]): boolean {
  if (event.isComposing || hotkey.length === 0) return false;
  for (const mod of MODIFIER_LIST) {
    if (event[mod] !== hotkey.includes(mod)) return false;
  }
  const keys = hotkey.filter((key) => !(key in MODIFIER_KEYS));
  return keys.length > 0 && keys.every((key) => event.code === key);
}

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

interface ToastItemProps extends zagToast.Props<string> {
  paused?: boolean;
  message?: string;
}

interface ChildEntry {
  id: string;
  el: HTMLElement;
  runAction: () => void;
  update: (next: Partial<ToastItemProps>, openIndex: number) => void;
  destroy: () => void;
}

/** Start a Zag toast group machine for one `[data-eris="toast"]` root. Returns its cleanup. */
export function createToaster(root: HTMLElement): Cleanup {
  const data = root.dataset;
  const id = data.erisId || "default";
  const rawPosition = data.position as ToastPosition | undefined;
  const position: ToastPosition =
    rawPosition && Object.hasOwn(POSITION_TO_PLACEMENT, rawPosition) ? rawPosition : "bottom-right";
  const placement = POSITION_TO_PLACEMENT[position];
  const overlap = data.overlap !== "false";
  const rawVisibleToasts = data.visibleToasts ? Number(data.visibleToasts) : 3;
  const visibleToasts = Number.isFinite(rawVisibleToasts) && rawVisibleToasts > 0 ? rawVisibleToasts : 3;
  const rawMax = data.max ? Number(data.max) : 24;
  const max = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : 24;
  const duration = data.duration ? Number(data.duration) : 5000;
  const gap = data.gap ? Number(data.gap) : 12;
  const offsets = data.offsets || "1rem";
  const hotkey =
    data.hotkey !== undefined
      ? data.hotkey
          .split("+")
          .map((key) => key.trim())
          .filter(Boolean)
      : ["altKey", "KeyT"];
  const pauseOnPageIdle = data.pauseOnPageIdle !== "false";
  const label = data.label || "Notifications";
  const closeLabel = data.closeLabel || "Dismiss notification";
  const formattedHotkey = formatHotkey(hotkey);
  const regionLabel = formattedHotkey ? `${label} (${formattedHotkey})` : label;

  const groupEl = part<HTMLElement>(root, "group");
  const templateEl = part<HTMLTemplateElement>(root, "template");
  if (!groupEl || !templateEl) return () => {};

  const store = zagToast.createStore<string>({
    placement,
    overlap,
    max,
    duration: duration === Infinity || (Number.isFinite(duration) && duration >= 0) ? duration : 5000,
    gap: Number.isFinite(gap) && gap >= 0 ? gap : 12,
    offsets,
    hotkey: DISABLED_ZAG_HOTKEY,
    pauseOnPageIdle,
    removeDelay: 200,
  });

  if (!mountedIds.includes(id)) mountedIds.push(id);

  const groupMachine = new VanillaMachine(zagToast.group.machine, { id, store });
  // Zag looks up the toast region by `toast-group:${placement}`, ignoring the group machine id.
  // Resolve that lookup straight to this toaster's own groupEl so two toasters sharing a corner
  // never collide on DOM id, hotkeys, or dismissable-branch registration.
  const defaultGetById = groupMachine.scope.getById.bind(groupMachine.scope);
  groupMachine.scope.getById = ((elId: string) =>
    elId === `toast-group:${store.attrs.placement}`
      ? groupEl
      : defaultGetById(elId)) as typeof groupMachine.scope.getById;
  const children = new Map<string, ChildEntry>();
  let currentPosition = position;

  let focusedViaHotkey = false;
  let pointerDownOutside = false;
  let pointerResetTimer: number | undefined;
  let inActionClick = false;
  let restoringFocus = false;
  let disposed = false;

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
    const last = groupMachine.refs.get("lastFocusedEl");
    focusedViaHotkey = false;
    clearHotkeyRings();
    // Clear Zag's ref before focusing so REGION.BLUR and clearPointerWithin do not double-focus.
    groupMachine.refs.set("lastFocusedEl", null);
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

  const findEntryByEl = (el: HTMLElement): ChildEntry | undefined => {
    for (const entry of children.values()) {
      if (entry.el === el) return entry;
    }
    return undefined;
  };

  const mountChild = (toastProps: ToastItemProps, index: number, openIndex: number) => {
    const toastId = toastProps.id;
    if (!toastId) return;

    const fragment = templateEl.content.cloneNode(true) as DocumentFragment;
    const el = fragment.querySelector<HTMLElement>('[data-part="root"]');
    if (!el) return;

    const ghostBefore = el.querySelector<HTMLElement>('[data-part="ghost-before"]');
    const ghostAfter = el.querySelector<HTMLElement>('[data-part="ghost-after"]');
    const iconWrap = el.querySelector<HTMLElement>('[data-part="icon"]');
    const bodyEl = el.querySelector<HTMLElement>('[data-part="body"]');
    const titleEl = el.querySelector<HTMLElement>('[data-part="title"]');
    const descEl = el.querySelector<HTMLElement>('[data-part="description"]');
    const actionsWrap = el.querySelector<HTMLElement>('[data-part="actions"]');
    const actionEl = el.querySelector<HTMLButtonElement>('[data-part="action-trigger"]');
    const closeEl = el.querySelector<HTMLButtonElement>('[data-part="close-trigger"]');

    let currentOpenIndex = openIndex;
    let currentProps: ToastItemProps = {
      ...toastProps,
      paused: Boolean(toastProps.paused) || openIndex >= visibleToasts,
      index,
      parent: groupMachine.service,
      translations: { closeTriggerLabel: closeLabel },
    };

    const childMachine = new VanillaMachine(zagToast.machine, () => currentProps);
    const spreadCleanups = new Map<HTMLElement, () => void>();
    const applySpread = (node: HTMLElement | null, attrs: Record<string, unknown>) => {
      if (!node) return;
      spreadCleanups.set(node, spreadProps(node, attrs));
    };

    const onToastBlur = () => {
      delete el.dataset.hotkeyFocus;
    };
    el.addEventListener("blur", onToastBlur);

    let wasVisible = true;
    const renderChild = () => {
      const api = zagToast.connect(childMachine.service, normalizeProps);
      const dismissingWhileFocused = wasVisible && !api.visible && el.contains(document.activeElement);
      const showRingOnDismiss = Boolean(el.dataset.hotkeyFocus) || focusedViaHotkey;
      wasVisible = api.visible;

      const rootProps = api.getRootProps();
      const isCollapsed = groupMachine.service.state.matches("overlap");
      const isOverflow = api.visible && currentOpenIndex >= visibleToasts;
      if (isOverflow) {
        rootProps["data-overflow"] = "";
        const overflowStyle: Record<string, string | number | undefined> = {
          ...(rootProps.style as Record<string, string | number | undefined>),
          "--opacity": "0",
          pointerEvents: "none",
        };
        if (isCollapsed) {
          const clampedIndex = visibleToasts - 1;
          overflowStyle["--y"] = `calc(var(--lift-amount) * ${clampedIndex})`;
          overflowStyle["--scale"] = String(Math.max(0.5, 1 - clampedIndex * 0.05));
        }
        rootProps.style = overflowStyle;
      }
      applySpread(el, rootProps);
      if (dismissingWhileFocused) {
        // Programmatic toast.dismiss() while focused: wait for Zag's queued TOAST.DISMISS
        // microtask, then rescue focus if it stayed on the dismissing toast or fell to <body>.
        queueMicrotask(() => {
          if (disposed || !el.isConnected) return;
          const active = document.activeElement;
          if (el.contains(active) || !active || active === document.body) {
            handoffFocusFromToast(el, showRingOnDismiss);
          }
          el.inert = true;
        });
      } else {
        const nextInert = !api.visible || isOverflow;
        if (el.inert !== nextInert) el.inert = nextInert;
      }
      applySpread(ghostBefore, api.getGhostBeforeProps());
      applySpread(ghostAfter, api.getGhostAfterProps());

      if (iconWrap) {
        let matched = false;
        iconWrap.querySelectorAll<SVGElement>("[data-icon]").forEach((svg) => {
          const show = svg.dataset.icon === api.type;
          const isHidden = svg.classList.contains("hidden");
          if (isHidden === show) svg.classList.toggle("hidden", !show);
          if (show) matched = true;
        });
        if (iconWrap.hidden !== !matched) iconWrap.hidden = !matched;
      }

      if (bodyEl) {
        if (titleEl) {
          if (api.title != null && api.title !== "") {
            const nextTitle = String(api.title);
            if (titleEl.parentNode !== bodyEl) bodyEl.insertBefore(titleEl, bodyEl.firstChild);
            if (titleEl.textContent !== nextTitle) titleEl.textContent = nextTitle;
            applySpread(titleEl, api.getTitleProps());
          } else if (titleEl.parentNode === bodyEl) {
            spreadCleanups.get(titleEl)?.();
            spreadCleanups.delete(titleEl);
            titleEl.remove();
          }
        }

        if (descEl) {
          if (api.description != null && api.description !== "") {
            const nextDesc = String(api.description);
            if (descEl.parentNode !== bodyEl) {
              const afterTitle = titleEl?.parentNode === bodyEl ? titleEl.nextSibling : bodyEl.firstChild;
              bodyEl.insertBefore(descEl, afterTitle);
            }
            if (descEl.textContent !== nextDesc) descEl.textContent = nextDesc;
            applySpread(descEl, api.getDescriptionProps());
          } else if (descEl.parentNode === bodyEl) {
            spreadCleanups.get(descEl)?.();
            spreadCleanups.delete(descEl);
            descEl.remove();
          }
        }

        if (actionsWrap && actionEl) {
          const action = currentProps.action;
          if (action) {
            if (actionsWrap.parentNode !== bodyEl) bodyEl.appendChild(actionsWrap);
            if (actionEl.textContent !== action.label) actionEl.textContent = action.label;
            applySpread(actionEl, api.getActionTriggerProps());
          } else if (actionsWrap.parentNode === bodyEl) {
            spreadCleanups.get(actionEl)?.();
            spreadCleanups.delete(actionEl);
            actionsWrap.remove();
          }
        }
      }

      if (closeEl) {
        if (api.closable) {
          if (closeEl.parentNode !== el) el.appendChild(closeEl);
          applySpread(closeEl, api.getCloseTriggerProps());
        } else if (closeEl.parentNode === el) {
          spreadCleanups.get(closeEl)?.();
          spreadCleanups.delete(closeEl);
          closeEl.remove();
        }
      }
    };

    // Render once before start so the root, title and description ids exist for Zag's observers.
    renderChild();
    groupEl.insertBefore(el, groupEl.children[index] ?? null);

    const unsubscribe = childMachine.subscribe(renderChild);
    childMachine.start();

    children.set(toastId, {
      id: toastId,
      el,
      runAction: () => currentProps.action?.onClick?.(),
      update: (next, nextOpenIndex) => {
        currentOpenIndex = nextOpenIndex;
        currentProps = {
          ...currentProps,
          ...next,
          paused: Boolean(next.paused) || nextOpenIndex >= visibleToasts,
          parent: groupMachine.service,
          translations: { closeTriggerLabel: closeLabel },
        };
        // Passing {} notifies watchers and subscribers without pushing a new source function.
        childMachine.updateProps({});
      },
      destroy: () => {
        el.removeEventListener("blur", onToastBlur);
        unsubscribe();
        childMachine.stop();
        spreadCleanups.forEach((fn) => fn());
        spreadCleanups.clear();
        el.remove();
      },
    });
  };

  let groupSpreadCleanup: (() => void) | undefined;

  const renderGroup = () => {
    const api = zagToast.group.connect(groupMachine.service, normalizeProps);
    const toasts = api.getToasts() as ToastItemProps[];
    const props = api.getGroupProps({ label });
    // Scope the region DOM id per toaster instance so two toasters at the same placement stay unique.
    props.id = `toast-group:${id}:${store.attrs.placement}`;
    // Replace Zag's raw `altKey+T` suffix with a human-readable shortcut for screen readers.
    props["aria-label"] = regionLabel;
    // Keep the live region mounted for screen readers, but unfocusable when empty so the
    // hotkey never moves focus into an empty viewport. Update props before spreadProps so
    // spreadProps restores tabindex="-1" as soon as a toast opens.
    if (toasts.length === 0) {
      props.tabindex = undefined;
      focusedViaHotkey = false;
    }
    groupSpreadCleanup = spreadProps(groupEl, props);

    const activeIds = new Set(toasts.map((item) => item.id).filter((v): v is string => Boolean(v)));
    for (const [childId, entry] of children) {
      if (!activeIds.has(childId)) {
        if (entry.el.contains(document.activeElement)) {
          handoffFocusFromToast(entry.el, Boolean(entry.el.dataset.hotkeyFocus));
        }
        entry.destroy();
        children.delete(childId);
      }
    }

    let nextOpenIndex = 0;
    toasts.forEach((toastProps, index) => {
      const toastId = toastProps.id;
      if (!toastId) return;
      const isDismissing = toastProps.message === "DISMISS";
      const openIndex = isDismissing ? -1 : nextOpenIndex++;
      const existing = children.get(toastId);
      if (existing) {
        existing.update({ ...toastProps, index }, openIndex);
      } else {
        mountChild(toastProps, index, openIndex);
      }
    });

    const openToasts = toasts.filter((item) => item.message !== "DISMISS" && item.id);

    // Keep timers paused and an overlapping stack expanded while focus is inside it, even if a
    // dismissing toast's blur/mouseleave transiently cleared Zag's interaction flags.
    if (openToasts.length > 0 && groupEl.contains(document.activeElement)) {
      groupMachine.refs.set("isFocusWithin", true);
      if (openToasts.some((item) => !item.paused)) {
        store.pause();
      }
      if (overlap && openToasts.length > 1 && groupMachine.service.state.matches("overlap")) {
        store.expand();
      }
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
          store.dismiss(entry.id);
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
    groupMachine.send({ type: "DOC.HOTKEY" });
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
      if (disposed) return;
      queueMicrotask(() => {
        if (disposed) return;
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
        groupMachine.refs.set("lastFocusedEl", null);
      }
      store.dismiss(entry.id);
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
      store.dismiss(entry.id);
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

    if (
      restoringFocus ||
      inActionClick ||
      pointerDownOutside ||
      !hadHotkeyFocus ||
      groupMachine.refs.get("isPointerWithin")
    ) {
      groupMachine.refs.set("lastFocusedEl", null);
      return;
    }

    const last = groupMachine.refs.get("lastFocusedEl");
    if (last && !canFocus(last)) {
      groupMachine.refs.set("lastFocusedEl", null);
      queueMicrotask(() => {
        if (disposed) return;
        if (!groupEl.contains(document.activeElement)) focusFallback(root);
      });
    }
  };

  const setPosition = (next: ToastPosition) => {
    if (!Object.hasOwn(POSITION_TO_PLACEMENT, next) || next === currentPosition) return;
    currentPosition = next;
    root.dataset.position = next;
    // Zag reads placement from store.attrs on every connect, so the group and each open toast follow.
    store.attrs.placement = POSITION_TO_PLACEMENT[next];
    renderGroup();
    // Zag looks the region up by its placement-derived id, so re-register it as a dismissable branch.
    groupMachine.getParams().action(["clearDismissableBranch", "setDismissableBranch"]);
  };

  const instance: ToasterInstance = { store, setPosition };
  toasters.set(id, instance);

  window.addEventListener("keydown", onWindowKeyDown, true);
  document.addEventListener("pointerdown", onDocPointerDown, true);
  document.addEventListener("pointerup", schedulePointerReset, true);
  document.addEventListener("pointercancel", schedulePointerReset, true);
  groupEl.addEventListener("focus", onGroupFocus);
  groupEl.addEventListener("keydown", onGroupKeyDown, true);
  groupEl.addEventListener("click", onGroupClickCapture, true);
  groupEl.addEventListener("focusout", onGroupFocusOutCapture, true);

  renderGroup();
  const unsubscribeGroup = groupMachine.subscribe(renderGroup);
  groupMachine.start();
  root.dataset.ready = "";

  return () => {
    disposed = true;
    if (pointerResetTimer !== undefined) window.clearTimeout(pointerResetTimer);
    window.removeEventListener("keydown", onWindowKeyDown, true);
    document.removeEventListener("pointerdown", onDocPointerDown, true);
    document.removeEventListener("pointerup", schedulePointerReset, true);
    document.removeEventListener("pointercancel", schedulePointerReset, true);
    groupEl.removeEventListener("focus", onGroupFocus);
    groupEl.removeEventListener("keydown", onGroupKeyDown, true);
    groupEl.removeEventListener("click", onGroupClickCapture, true);
    groupEl.removeEventListener("focusout", onGroupFocusOutCapture, true);

    for (const entry of children.values()) {
      entry.destroy();
    }
    children.clear();

    // Do not restore focus to an element on the outgoing page during Astro view transitions.
    groupMachine.refs.set("lastFocusedEl", null);
    unsubscribeGroup();
    groupMachine.stop();
    groupSpreadCleanup?.();

    if (toasters.get(id) === instance) {
      toasters.delete(id);
      const idx = mountedIds.indexOf(id);
      if (idx !== -1) mountedIds.splice(idx, 1);
    }
    delete root.dataset.ready;
  };
}
