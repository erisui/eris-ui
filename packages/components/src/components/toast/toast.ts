import * as zagToast from "@zag-js/toast";
import { spreadProps } from "@zag-js/vanilla";
import { part, type Cleanup } from "@/lib/eris/mount";
import { createFocusCoordinator } from "./focus-coordinator";
import { formatHotkey } from "./hotkey";
import { mountToastItem, type ToastItemEntry } from "./toast-item";
import { DISABLED_ZAG_HOTKEY, createGroupAdapter, type ToastItemProps } from "./zag-adapter";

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

interface ToasterInstance {
  store: zagToast.Store<string>;
  setPosition: (position: ToastPosition) => void;
}

interface ToasterConfig {
  id: string;
  position: ToastPosition;
  placement: zagToast.Placement;
  overlap: boolean;
  visibleToasts: number;
  max: number;
  duration: number;
  gap: number;
  offsets: string;
  hotkey: string[];
  pauseOnPageIdle: boolean;
  label: string;
  closeLabel: string;
  regionLabel: string;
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

function registerInstance(id: string, instance: ToasterInstance): () => void {
  if (!mountedIds.includes(id)) mountedIds.push(id);
  toasters.set(id, instance);
  return () => {
    if (toasters.get(id) === instance) {
      toasters.delete(id);
      const idx = mountedIds.indexOf(id);
      if (idx !== -1) mountedIds.splice(idx, 1);
    }
  };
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

function parseToasterConfig(data: DOMStringMap): ToasterConfig {
  const id = data.erisId || "default";
  const rawPosition = data.position as ToastPosition | undefined;
  const position: ToastPosition =
    rawPosition && Object.hasOwn(POSITION_TO_PLACEMENT, rawPosition) ? rawPosition : "bottom-right";
  const rawVisibleToasts = data.visibleToasts ? Number(data.visibleToasts) : 3;
  const rawMax = data.max ? Number(data.max) : 24;
  const rawDuration = data.duration ? Number(data.duration) : 5000;
  const rawGap = data.gap ? Number(data.gap) : 12;
  const hotkey =
    data.hotkey !== undefined
      ? data.hotkey
          .split("+")
          .map((key) => key.trim())
          .filter(Boolean)
      : ["altKey", "KeyT"];
  const label = data.label || "Notifications";
  const formattedHotkey = formatHotkey(hotkey);

  return {
    id,
    position,
    placement: POSITION_TO_PLACEMENT[position],
    overlap: data.overlap !== "false",
    visibleToasts: Number.isFinite(rawVisibleToasts) && rawVisibleToasts > 0 ? rawVisibleToasts : 3,
    max: Number.isFinite(rawMax) && rawMax > 0 ? rawMax : 24,
    duration:
      rawDuration === Infinity || (Number.isFinite(rawDuration) && rawDuration >= 0) ? rawDuration : 5000,
    gap: Number.isFinite(rawGap) && rawGap >= 0 ? rawGap : 12,
    offsets: data.offsets || "1rem",
    hotkey,
    pauseOnPageIdle: data.pauseOnPageIdle !== "false",
    label,
    closeLabel: data.closeLabel || "Dismiss notification",
    regionLabel: formattedHotkey ? `${label} (${formattedHotkey})` : label,
  };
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

/** Start a Zag toast group machine for one `[data-eris="toast"]` root. Returns its cleanup. */
export function createToaster(root: HTMLElement): Cleanup {
  const groupEl = part<HTMLElement>(root, "group");
  const templateEl = part<HTMLTemplateElement>(root, "template");
  if (!groupEl || !templateEl) return () => {};

  const config = parseToasterConfig(root.dataset);
  const store = zagToast.createStore<string>({
    placement: config.placement,
    overlap: config.overlap,
    max: config.max,
    duration: config.duration,
    gap: config.gap,
    offsets: config.offsets,
    hotkey: DISABLED_ZAG_HOTKEY,
    pauseOnPageIdle: config.pauseOnPageIdle,
    removeDelay: 200,
  });

  const group = createGroupAdapter(config.id, store, groupEl);
  const children = new Map<string, ToastItemEntry>();
  let currentPosition = config.position;
  let disposed = false;
  let groupSpreadCleanup: (() => void) | undefined;

  const findEntryByEl = (el: HTMLElement): ToastItemEntry | undefined => {
    for (const entry of children.values()) {
      if (entry.el === el) return entry;
    }
    return undefined;
  };

  const focus = createFocusCoordinator({
    root,
    groupEl,
    hotkey: config.hotkey,
    group,
    dismissToast: (toastId) => store.dismiss(toastId),
    findEntryByEl,
    isDisposed: () => disposed,
  });

  const renderGroup = () => {
    const api = group.connect();
    const toasts = api.getToasts() as ToastItemProps[];
    const props = api.getGroupProps({ label: config.label });
    // Scope the region DOM id per toaster instance so two toasters at the same placement stay unique.
    props.id = `toast-group:${config.id}:${group.getPlacement()}`;
    // Replace Zag's raw `altKey+T` suffix with a human-readable shortcut for screen readers.
    props["aria-label"] = config.regionLabel;
    // Keep the live region mounted for screen readers, but unfocusable when empty so the
    // hotkey never moves focus into an empty viewport. Update props before spreadProps so
    // spreadProps restores tabindex="-1" as soon as a toast opens.
    if (toasts.length === 0) {
      props.tabindex = undefined;
      focus.clearHotkeyFocus();
    }
    groupSpreadCleanup = spreadProps(groupEl, props);

    const activeIds = new Set(toasts.map((item) => item.id).filter((v): v is string => Boolean(v)));
    for (const [childId, entry] of children) {
      if (!activeIds.has(childId)) {
        if (entry.el.contains(document.activeElement)) {
          focus.handoffFocusFromToast(entry.el, Boolean(entry.el.dataset.hotkeyFocus));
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
        const entry = mountToastItem({
          toastProps,
          index,
          openIndex,
          groupEl,
          templateEl,
          group,
          visibleToasts: config.visibleToasts,
          closeLabel: config.closeLabel,
          isDisposed: () => disposed,
          isFocusedViaHotkey: focus.isFocusedViaHotkey,
          handoffFocusFromToast: focus.handoffFocusFromToast,
        });
        if (entry) children.set(toastId, entry);
      }
    });

    const openToasts = toasts.filter((item) => item.message !== "DISMISS" && item.id);

    // Keep timers paused and an overlapping stack expanded while focus is inside it, even if a
    // dismissing toast's blur/mouseleave transiently cleared Zag's interaction flags.
    if (openToasts.length > 0 && groupEl.contains(document.activeElement)) {
      group.setFocusWithin(true);
      if (openToasts.some((item) => !item.paused)) {
        store.pause();
      }
      if (config.overlap && openToasts.length > 1 && group.isOverlapping()) {
        store.expand();
      }
    }
  };

  const setPosition = (next: ToastPosition) => {
    if (!Object.hasOwn(POSITION_TO_PLACEMENT, next) || next === currentPosition) return;
    currentPosition = next;
    root.dataset.position = next;
    group.setPlacement(POSITION_TO_PLACEMENT[next]);
    renderGroup();
    group.reregisterDismissableBranch();
  };

  const unregister = registerInstance(config.id, { store, setPosition });

  renderGroup();
  const unsubscribeGroup = group.subscribe(renderGroup);
  group.start();
  root.dataset.ready = "";

  return () => {
    disposed = true;
    focus.destroy();

    for (const entry of children.values()) {
      entry.destroy();
    }
    children.clear();

    // Do not restore focus to an element on the outgoing page during Astro view transitions.
    group.setLastFocusedEl(null);
    unsubscribeGroup();
    group.stop();
    groupSpreadCleanup?.();

    unregister();
    delete root.dataset.ready;
  };
}
