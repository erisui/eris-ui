import * as dialog from "@zag-js/dialog";
import { VanillaMachine, normalizeProps, spreadProps as zagSpreadProps, type Attrs } from "@zag-js/vanilla";
import { part, parts, type Cleanup } from "@/lib/eris/mount";

/** True when focus can land on the element right now: in the page, shown, and not disabled. */
function canFocus(el: Element | null | undefined): el is HTMLElement {
  if (!(el instanceof HTMLElement) || !el.isConnected) return false;
  if (el.matches(":disabled") || el.closest("[inert]")) return false;
  return el.checkVisibility?.({ visibilityProperty: true }) ?? el.getClientRects().length > 0;
}

/**
 * Where focus goes when nothing better is left: the nearest focusable ancestor of the
 * dialog, else the page's main landmark. Keeps focus in the content, not on <body>.
 */
function fallbackFocus(root: HTMLElement): HTMLElement | null {
  const nearest = root.isConnected
    ? root.parentElement?.closest<HTMLElement>("[tabindex], main, [role='main']")
    : null;
  const el = nearest || document.querySelector<HTMLElement>("main, [role='main']");
  if (!canFocus(el)) return null;
  if (!el.hasAttribute("tabindex")) {
    // Focusable just for this landing, so a later click on the page does not focus it.
    el.tabIndex = -1;
    el.addEventListener("blur", () => el.removeAttribute("tabindex"), { once: true });
  }
  return el;
}

/** Start a Zag dialog machine for one [data-eris="dialog"] root. Returns its cleanup. */
export function createDialog(root: HTMLElement): Cleanup {
  const data = root.dataset;
  const role = data.role === "alertdialog" ? "alertdialog" : "dialog";
  const closeOnInteractOutside =
    data.closeOnInteractOutside === undefined
      ? role !== "alertdialog"
      : data.closeOnInteractOutside !== "false";
  const closeOnEscape = data.closeOnEscape !== "false";

  const triggers = parts(root, "trigger");
  const backdrop = part(root, "backdrop");
  const positioner = part(root, "positioner");
  const content = part(root, "content");
  const title = part(root, "title");
  const description = part(root, "description");
  const closers = parts(root, "close");

  const isDev = (import.meta as { env?: { DEV?: boolean } }).env?.DEV;
  if (isDev && role === "alertdialog" && !description) {
    console.warn(
      `[eris-ui] Dialog "${data.erisId}" has role="alertdialog" without a DialogDescription. Add a DialogDescription so assistive technology can announce the message.`,
    );
  }

  // Runs when the dialog opens. Explicit initialFocus wins; for alertdialog without one,
  // fall back to the first usable close button.
  const initialFocusEl = () => {
    const bySelector = data.initialFocus ? content?.querySelector(data.initialFocus) : null;
    if (canFocus(bySelector)) return bySelector;
    const marked = closers.find((el) => el.hasAttribute("data-initial-focus"));
    if (canFocus(marked)) return marked;
    return role === "alertdialog" ? (closers.find(canFocus) ?? null) : null;
  };

  // Runs when the dialog closes. Returning null lets Zag focus the active trigger as usual.
  const finalFocusEl = () => {
    const chosen = data.finalFocus ? document.querySelector(data.finalFocus) : null;
    if (canFocus(chosen)) return chosen;
    const activeTrigger = triggers.find((el) => el.hasAttribute("data-current"));
    if (activeTrigger && canFocus(activeTrigger)) return null;
    // The trigger can be removed, hidden or disabled while the dialog is open.
    const usable = triggers.find(canFocus);
    if (usable) return usable === triggers[0] && !activeTrigger ? null : usable;
    return fallbackFocus(root);
  };

  const machine = new VanillaMachine(dialog.machine, {
    id: data.erisId!,
    defaultOpen: data.defaultOpen === "true",
    role,
    closeOnInteractOutside,
    closeOnEscape,
    initialFocusEl,
    finalFocusEl,
  });

  // Zag only moves focus on close once its focus trap is running. A dialog closed in the
  // frame it opened never gets there, so check where focus ended up and correct it.
  let settling = 0;
  const settleFocus = () => {
    cancelAnimationFrame(settling);
    settling = requestAnimationFrame(() => {
      const active = document.activeElement;
      const stranded =
        !active ||
        active === document.body ||
        content?.contains(active) ||
        triggers.includes(active as HTMLElement);
      if (!stranded) return;
      const target = finalFocusEl();
      if (target && target !== active) target.focus({ preventScroll: true });
    });
  };

  // spreadProps returns a cleanup that removes the listeners it added. Keep the latest per element.
  const spreads = new Map<HTMLElement, () => void>();
  const spreadProps = (el: HTMLElement, attrs: Attrs) => {
    spreads.set(el, zagSpreadProps(el, attrs));
  };
  let wasOpen = false;
  const render = () => {
    const api = dialog.connect(machine.service, normalizeProps);
    triggers.forEach((el, i) =>
      spreadProps(
        el,
        triggers.length > 1 ? api.getTriggerProps({ value: String(i) }) : api.getTriggerProps(),
      ),
    );
    if (backdrop) spreadProps(backdrop, api.getBackdropProps());
    if (positioner) spreadProps(positioner, api.getPositionerProps());
    if (content) spreadProps(content, api.getContentProps());
    if (title) spreadProps(title, api.getTitleProps());
    if (description) spreadProps(description, api.getDescriptionProps());
    closers.forEach((el, i) => {
      const closeProps = api.getCloseTriggerProps();
      if (i > 0 && closeProps.id) closeProps.id = `${closeProps.id}:${i}`;
      spreadProps(el, closeProps);
    });
    root.dataset.state = api.open ? "open" : "closed";
    if (wasOpen && !api.open) settleFocus();
    wasOpen = api.open;
  };

  // Render once before start so every part has the id Zag looks it up by.
  render();
  const unsubscribe = machine.subscribe(render);
  machine.start();

  return () => {
    cancelAnimationFrame(settling);
    unsubscribe();
    machine.stop();
    spreads.forEach((off) => off());
  };
}
