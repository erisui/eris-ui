import * as drawer from "@zag-js/drawer";
import { VanillaMachine, normalizeProps, spreadProps as zagSpreadProps, type Attrs } from "@zag-js/vanilla";
import { part, parts, type Cleanup } from "@/lib/eris/mount";

/** The link this click follows in the same tab, or null when the page stays as it is. */
function followedLink(event: MouseEvent): HTMLAnchorElement | null {
  const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
  if (!link || event.defaultPrevented || event.button !== 0) return null;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return null;
  return /^https?:$/.test(link.protocol) ? link : null;
}

const withoutHash = (url: string) => url.split("#")[0];

/** Focus the element if it can take focus right now. Hidden and disabled elements cannot. */
function tryFocus(el: HTMLElement | null | undefined) {
  el?.focus({ preventScroll: true });
  return !!el && document.activeElement === el;
}

type Side = "top" | "right" | "bottom" | "left";
// Zag names the sideways swipes start and end. Without its dir prop those are left and right.
const SWIPE = { top: "up", right: "end", bottom: "down", left: "start" } as const;

/**
 * True when a swipe towards the sheet's edge would scroll something under the finger. That whole
 * gesture is a scroll. Otherwise Zag starts to drag once the scroll reaches its end, and closes the sheet.
 */
function scrollsFirst(target: Element, content: HTMLElement, side: Side) {
  for (let el: Element | null = target; el && content.contains(el); el = el.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(el);
    if (!/auto|scroll/.test(side === "left" || side === "right" ? overflowX : overflowY)) continue;
    const room = {
      top: el.scrollHeight - el.clientHeight - el.scrollTop,
      right: el.scrollLeft,
      bottom: el.scrollTop,
      left: el.scrollWidth - el.clientWidth - el.scrollLeft,
    };
    if (room[side] > 1) return true;
  }
  return false;
}

/** Start a Zag drawer machine for one [data-eris="sheet"] root. Returns its cleanup. */
export function createSheet(root: HTMLElement): Cleanup {
  const data = root.dataset;
  const triggers = parts(root, "trigger");
  const backdrop = part(root, "backdrop");
  const positioner = part(root, "positioner");
  const content = part(root, "content");
  const title = part(root, "title");
  const description = part(root, "description");
  const closers = parts(root, "close");
  const side = (content?.dataset.side ?? "right") as Side;
  // Keep an id the page gave a trigger. Zag looks triggers up by these.
  const triggerIds = triggers.map((el, i) => el.id || `sheet:${data.erisId}:trigger:${i}`);

  const machine = new VanillaMachine(drawer.machine, {
    id: data.erisId!,
    ids: { trigger: (value?: string) => triggerIds[Number(value ?? 0)]! },
    defaultOpen: data.defaultOpen === "true",
    closeOnInteractOutside: data.closeOnInteractOutside !== "false",
    closeOnEscape: data.closeOnEscape !== "false",
    initialFocusEl: () =>
      data.initialFocus ? (content?.querySelector<HTMLElement>(data.initialFocus) ?? null) : null,
    swipeDirection: SWIPE[side],
    // afterClose moves focus, once the page is unlocked.
    restoreFocus: false,
  });
  const connect = () => drawer.connect(machine.service, normalizeProps);

  // A same-page link waits here until the sheet has closed.
  let anchor = "";
  let closing = 0;
  const afterClose = () => {
    // Zag stays in its closing state until its own presence package sends this. CSS runs the exit here.
    content?.dispatchEvent(new Event("exitcomplete"));
    if (anchor) {
      // The browser scrolls to the target and Tab continues from there.
      location.href = anchor;
      anchor = "";
      return;
    }
    const active = document.activeElement as HTMLElement | null;
    const stranded =
      !active || active === document.body || content?.contains(active) || triggers.includes(active);
    if (!stranded) return;
    if (data.finalFocus && tryFocus(document.querySelector<HTMLElement>(data.finalFocus))) return;
    if (tryFocus(triggers.find((el) => el.hasAttribute("data-current")))) return;
    if (triggers.some(tryFocus)) return;
    // Every trigger is gone or hidden, so keep focus in the page's content, not on <body>.
    const main = document.querySelector<HTMLElement>("main, [role='main']");
    if (main && !main.hasAttribute("tabindex")) {
      main.tabIndex = -1;
      main.addEventListener("blur", () => main.removeAttribute("tabindex"), { once: true });
    }
    tryFocus(main);
  };

  // spreadProps returns a cleanup that removes the listeners it added. Keep the latest per element.
  const spreads = new Map<HTMLElement, () => void>();
  const spreadProps = (el: HTMLElement, attrs: Attrs) => {
    spreads.set(el, zagSpreadProps(el, attrs));
  };
  let wasOpen = false;
  const render = () => {
    const api = connect();
    if (api.open && !wasOpen && positioner && "togglePopover" in positioner) {
      // Hide it first, so it goes above anything that entered the top layer since last time. It is
      // not hidden on close, because that would cut the closing slide short.
      positioner.togglePopover(false);
      positioner.togglePopover(true);
    }
    triggers.forEach((el, i) =>
      spreadProps(
        el,
        triggers.length > 1 ? api.getTriggerProps({ value: String(i) }) : api.getTriggerProps(),
      ),
    );
    if (api.open) {
      // How far a swipe has moved the sheet, from 0 to 1. The classes in SheetContent read it.
      positioner?.style.setProperty("--swipe", String(api.dragging ? 1 - api.getOpenPercentage() : 0));
    }
    // Zag's inline styles are left out: a transform on the open sheet would trap a Dialog inside it.
    if (backdrop) {
      const { style: _, ...backdropProps } = api.getBackdropProps();
      spreadProps(backdrop, backdropProps);
    }
    if (positioner) {
      // Hiding the positioner would cut the closing slide short.
      const { style: _, hidden: __, ...positionerProps } = api.getPositionerProps();
      spreadProps(positioner, positionerProps);
    }
    if (content) {
      const { style: _, onpointerdown, ...contentProps } = api.getContentProps() as Attrs;
      spreadProps(content, {
        ...contentProps,
        onpointerdown(event: PointerEvent) {
          const target = event.target as Element;
          // A mouse keeps selecting text and dragging links.
          if (event.pointerType === "mouse") return;
          // A finger in a Dialog, Select or Menu inside the sheet does not drag the sheet behind it.
          if (target.closest('[data-part="positioner"], [data-part="backdrop"]') !== positioner) return;
          if (scrollsFirst(target, content, side)) return;
          onpointerdown(event);
        },
      });
    }
    if (title) spreadProps(title, api.getTitleProps());
    if (description) spreadProps(description, api.getDescriptionProps());
    closers.forEach((el) => {
      // Zag's id would be the same on every close button.
      const { id: _, ...closeProps } = api.getCloseTriggerProps();
      spreadProps(el, closeProps);
    });
    root.dataset.state = api.open ? "open" : "closed";
    if (api.open) cancelAnimationFrame(closing);
    else if (wasOpen) closing = requestAnimationFrame(afterClose);
    wasOpen = api.open;
  };

  // Following a link closes the sheet. Without this it would cover the section a #link scrolls to,
  // and stay open on the next page when Astro keeps its header across pages.
  const onClick = (event: MouseEvent) => {
    const link = followedLink(event);
    if (!link || !wasOpen) return;
    if (link.href.includes("#") && withoutHash(link.href) === withoutHash(location.href)) {
      // The page is locked while the sheet is open, and on iOS unlocking it restores the old
      // scroll position, so go to the target after that.
      event.preventDefault();
      anchor = link.href;
    }
    connect().setOpen(false);
  };
  content?.addEventListener("click", onClick);

  // A breakpoint class such as md:hidden can hide an open sheet. Close it, or the page stays locked.
  const resize = new ResizeObserver(() => {
    if (wasOpen && !content?.getClientRects().length) connect().setOpen(false);
  });
  if (content) resize.observe(content);

  // Render once before start so every part has the id Zag looks it up by.
  render();
  const unsubscribe = machine.subscribe(render);
  machine.start();
  root.dataset.ready = "";

  return () => {
    cancelAnimationFrame(closing);
    resize.disconnect();
    content?.removeEventListener("click", onClick);
    unsubscribe();
    machine.stop();
    spreads.forEach((off) => off());
    delete root.dataset.ready;
  };
}
