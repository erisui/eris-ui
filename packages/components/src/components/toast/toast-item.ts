import * as zagToast from "@zag-js/toast";
import { VanillaMachine, normalizeProps, spreadProps } from "@zag-js/vanilla";
import type { ToastGroupAdapter, ToastItemProps } from "./zag-adapter";

export interface ToastItemEntry {
  id: string;
  el: HTMLElement;
  runAction: () => void;
  update: (next: Partial<ToastItemProps>, openIndex: number) => void;
  destroy: () => void;
}

export interface MountToastItemOptions {
  toastProps: ToastItemProps;
  index: number;
  openIndex: number;
  groupEl: HTMLElement;
  templateEl: HTMLTemplateElement;
  group: ToastGroupAdapter;
  visibleToasts: number;
  closeLabel: string;
  isDisposed: () => boolean;
  isFocusedViaHotkey: () => boolean;
  handoffFocusFromToast: (toastEl: HTMLElement, showRing: boolean) => void;
}

/** Clone the toast template, wire its Zag child machine, and mount it into `groupEl`. */
export function mountToastItem({
  toastProps,
  index,
  openIndex,
  groupEl,
  templateEl,
  group,
  visibleToasts,
  closeLabel,
  isDisposed,
  isFocusedViaHotkey,
  handoffFocusFromToast,
}: MountToastItemOptions): ToastItemEntry | undefined {
  const toastId = toastProps.id;
  if (!toastId) return undefined;

  const fragment = templateEl.content.cloneNode(true) as DocumentFragment;
  const el = fragment.querySelector<HTMLElement>('[data-part="root"]');
  if (!el) return undefined;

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
    parent: group.service,
    translations: { closeTriggerLabel: closeLabel },
  };

  const childMachine = new VanillaMachine(zagToast.machine, () => currentProps);
  const spreadCleanups = new Map<HTMLElement, () => void>();
  const applySpread = (node: HTMLElement | null, attrs: Record<string, unknown>) => {
    if (!node) return;
    spreadCleanups.set(node, spreadProps(node, attrs));
  };
  const clearSpread = (node: HTMLElement) => {
    spreadCleanups.get(node)?.();
    spreadCleanups.delete(node);
  };

  const onToastBlur = () => {
    delete el.dataset.hotkeyFocus;
  };
  el.addEventListener("blur", onToastBlur);

  let wasVisible = true;
  const renderChild = () => {
    const api = zagToast.connect(childMachine.service, normalizeProps);
    const dismissingWhileFocused = wasVisible && !api.visible && el.contains(document.activeElement);
    const showRingOnDismiss = Boolean(el.dataset.hotkeyFocus) || isFocusedViaHotkey();
    wasVisible = api.visible;

    const rootProps = api.getRootProps();
    const isCollapsed = group.isOverlapping();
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
        if (isDisposed() || !el.isConnected) return;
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
          clearSpread(titleEl);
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
          clearSpread(descEl);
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
          clearSpread(actionEl);
          actionsWrap.remove();
        }
      }
    }

    if (closeEl) {
      if (api.closable) {
        if (closeEl.parentNode !== el) el.appendChild(closeEl);
        applySpread(closeEl, api.getCloseTriggerProps());
      } else if (closeEl.parentNode === el) {
        clearSpread(closeEl);
        closeEl.remove();
      }
    }
  };

  // Render once before start so the root, title and description ids exist for Zag's observers.
  renderChild();
  groupEl.insertBefore(el, groupEl.children[index] ?? null);

  const unsubscribe = childMachine.subscribe(renderChild);
  childMachine.start();

  return {
    id: toastId,
    el,
    runAction: () => currentProps.action?.onClick?.(),
    update: (next, nextOpenIndex) => {
      currentOpenIndex = nextOpenIndex;
      currentProps = {
        ...currentProps,
        ...next,
        paused: Boolean(next.paused) || nextOpenIndex >= visibleToasts,
        parent: group.service,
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
  };
}
