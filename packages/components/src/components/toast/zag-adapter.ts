import * as zagToast from "@zag-js/toast";
import { VanillaMachine, normalizeProps } from "@zag-js/vanilla";

export interface ToastItemProps extends zagToast.Props<string> {
  paused?: boolean;
  message?: string;
}

/**
 * Sentinel passed to Zag's store so its loose `trackHotKeyPress` never fires on extra modifiers,
 * while a modal dialog is open, or while the last toast is dismissing. Never pass `[]`, because
 * `[].every(...)` is true for every keydown.
 */
export const DISABLED_ZAG_HOTKEY = ["__eris_disabled__"];

/**
 * Single audit point for `@zag-js/toast` internal hooks (tested with `@zag-js/toast@^1.47.0`).
 *
 * Private/undocumented couplings isolated here:
 * - `groupMachine.scope.getById`: overridden to resolve `toast-group:${placement}` to this
 *   toaster's `groupEl` so multiple toasters sharing a corner never collide on DOM id, hotkeys,
 *   or dismissable-branch registration.
 * - `store.attrs.placement`: mutated directly so the group and open toasts move in place.
 * - `groupMachine.getParams().action(["clearDismissableBranch", "setDismissableBranch"])`:
 *   re-registers the region after placement changes.
 * - `groupMachine.refs.get/set("lastFocusedEl" | "isFocusWithin" | "isPointerWithin")`:
 *   coordinates focus restoration, hover/focus pause, and overlap expansion.
 */
export function createGroupAdapter(id: string, store: zagToast.Store<string>, groupEl: HTMLElement) {
  const groupMachine = new VanillaMachine(zagToast.group.machine, { id, store });

  const defaultGetById = groupMachine.scope.getById.bind(groupMachine.scope);
  groupMachine.scope.getById = ((elId: string) =>
    elId === `toast-group:${store.attrs.placement}`
      ? groupEl
      : defaultGetById(elId)) as typeof groupMachine.scope.getById;

  return {
    service: groupMachine.service,
    connect: () => zagToast.group.connect(groupMachine.service, normalizeProps),
    subscribe: (listener: () => void) => groupMachine.subscribe(listener),
    start: () => groupMachine.start(),
    stop: () => groupMachine.stop(),
    sendHotkey: () => groupMachine.send({ type: "DOC.HOTKEY" }),
    isOverlapping: () => groupMachine.service.state.matches("overlap"),

    getPlacement: () => store.attrs.placement,
    setPlacement: (placement: zagToast.Placement) => {
      // Zag reads placement from store.attrs on every connect, so the group and open toasts follow.
      store.attrs.placement = placement;
    },
    reregisterDismissableBranch: () => {
      // Zag looks the region up by its placement-derived id, so re-register it as a dismissable branch.
      groupMachine.getParams().action(["clearDismissableBranch", "setDismissableBranch"]);
    },

    getLastFocusedEl: () => groupMachine.refs.get("lastFocusedEl") as Element | null | undefined,
    setLastFocusedEl: (el: HTMLElement | null) => {
      groupMachine.refs.set("lastFocusedEl", el);
    },
    setFocusWithin: (value: boolean) => {
      groupMachine.refs.set("isFocusWithin", value);
    },
    isPointerWithin: () => Boolean(groupMachine.refs.get("isPointerWithin")),
  };
}

export type ToastGroupAdapter = ReturnType<typeof createGroupAdapter>;
