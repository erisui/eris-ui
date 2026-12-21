import * as menu from "@zag-js/menu";
import { VanillaMachine, normalizeProps, spreadProps as zagSpreadProps, type Attrs } from "@zag-js/vanilla";
import { part, parts, type Cleanup } from "@/lib/eris/mount";
import { stayOnTrigger } from "@/lib/eris/overlay";
import { positioningFrom } from "@/lib/eris/positioning";

/** `detail` of the eris:select event an item fires when it is chosen. */
export interface MenuSelectDetail {
  /** The item's `value`. */
  value: string;
  /** New state of a checkbox item. Always true for a radio item. Absent for a plain item. */
  checked?: boolean;
  /** `name` of the MenuRadioGroup a radio item is in. */
  group?: string;
}

/**
 * Keep disabled items in Zag's arrow-key sequence (Zag skips [data-disabled]), while
 * exposing aria-disabled="true" and blocking pointer and keyboard activation.
 * normalizeProps lowercases event keys (onclick, onpointermove, ...), so filter case-insensitively.
 */
function asFocusableDisabledItem<T extends Record<string, unknown>>(itemProps: T, disabled: boolean): T {
  if (!disabled) return itemProps;
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(itemProps)) {
    const lower = key.toLowerCase();
    if (
      lower === "onclick" ||
      lower === "onpointermove" ||
      lower === "onpointerleave" ||
      lower === "onpointerdown"
    ) {
      continue;
    }
    next[key] = value;
  }
  next["aria-disabled"] = "true";
  next.onclick = (event: MouseEvent) => event.preventDefault();
  return next as T;
}

/** Start a Zag menu machine for one [data-eris="menu"] root. Returns its cleanup. */
export function createMenu(root: HTMLElement): Cleanup {
  const data = root.dataset;
  const triggers = parts(root, "trigger");
  const positioner = part(root, "positioner");
  const content = part(root, "content");
  const separators = parts(root, "separator");
  const items = parts(root, "item");
  const checkboxItems = parts(root, "checkbox-item");
  const radioItems = parts(root, "radio-item");
  const everyItem = [...items, ...checkboxItems, ...radioItems];

  // Read once: Zag rewrites data-value, data-disabled and data-state on every render.
  const base = new Map(
    everyItem.map((el) => {
      const close = el.dataset.itemCloseOnSelect;
      return [
        el,
        {
          value: el.dataset.value!,
          valueText: el.textContent?.trim() || el.dataset.value!,
          disabled: el.dataset.itemDisabled !== undefined,
          closeOnSelect: close === undefined ? undefined : close === "true",
        },
      ];
    }),
  );
  const byValue = new Map(everyItem.map((el) => [base.get(el)!.value, el]));

  // Zag does not keep checkbox and radio state. It lives here and is drawn on each render.
  const ticked = new Set(checkboxItems.filter((el) => el.dataset.state === "checked"));
  const groupByItem = new Map(
    radioItems.map((el) => [el, el.closest<HTMLElement>('[data-part="radio-group"]')]),
  );
  const chosen = new Map(
    parts(root, "radio-group").map((group) => [group, group.dataset.groupValue ?? null]),
  );
  const isChosen = (el: HTMLElement) => {
    const group = groupByItem.get(el);
    return !!group && chosen.get(group) === base.get(el)!.value;
  };
  const itemKind = new Map<HTMLElement, "item" | "checkbox" | "radio">([
    ...items.map((el) => [el, "item"] as const),
    ...checkboxItems.map((el) => [el, "checkbox"] as const),
    ...radioItems.map((el) => [el, "radio"] as const),
  ]);
  let selectionVersion = 0;

  const announce = (el: HTMLElement, detail: MenuSelectDetail) =>
    el.dispatchEvent(new CustomEvent<MenuSelectDetail>("eris:select", { bubbles: true, detail }));

  const machine = new VanillaMachine(menu.machine, {
    id: data.erisId!,
    closeOnSelect: data.closeOnSelect !== "false",
    loopFocus: data.loopFocus === "true",
    positioning: positioningFrom(data, "bottom-start"),
    onSelect({ value }) {
      const el = byValue.get(value);
      // Checkbox and radio items announce themselves once their new state is known.
      if (el && items.includes(el)) announce(el, { value });
    },
  });

  // APG: Tab closes an open menu, returns focus to the trigger, and lets the browser move
  // focus to the next (or previous, with Shift) focusable element.
  const onContentKeyDown = (event: KeyboardEvent) => {
    if (
      event.key !== "Tab" ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      root.dataset.state !== "open"
    ) {
      return;
    }
    event.stopImmediatePropagation();
    const activeTrigger = triggers.find((el) => el.hasAttribute("data-current")) ?? triggers[0];
    machine.service.send({ type: "CLOSE", restoreFocus: false });
    activeTrigger?.focus({ preventScroll: true });
  };
  content?.addEventListener("keydown", onContentKeyDown, true);

  // spreadProps returns a cleanup that removes the listeners it added. Keep the latest per element.
  const spreads = new Map<HTMLElement, () => void>();
  const spreadProps = (el: HTMLElement, attrs: Attrs) => {
    spreads.set(el, zagSpreadProps(el, attrs));
  };
  const renderItem = (api: menu.Api, el: HTMLElement) => {
    const props = base.get(el)!;
    const kind = itemKind.get(el);
    if (kind === "item") {
      spreadProps(
        el,
        asFocusableDisabledItem(api.getItemProps({ ...props, disabled: false }), props.disabled),
      );
      return;
    }
    if (kind === "checkbox") {
      const option = api.getOptionItemProps({
        ...props,
        disabled: false,
        type: "checkbox",
        checked: ticked.has(el),
        onCheckedChange(checked) {
          if (checked) ticked.add(el);
          else ticked.delete(el);
          selectionVersion++;
          render();
          announce(el, { value: props.value, checked });
        },
      });
      spreadProps(el, asFocusableDisabledItem(option, props.disabled));
      return;
    }
    const group = groupByItem.get(el);
    const option = api.getOptionItemProps({
      ...props,
      disabled: false,
      type: "radio",
      checked: isChosen(el),
      onCheckedChange() {
        if (!group) return;
        chosen.set(group, props.value);
        group.dataset.groupValue = props.value;
        selectionVersion++;
        render();
        announce(el, { value: props.value, checked: true, group: group.dataset.name });
      },
    });
    spreadProps(el, asFocusableDisabledItem(option, props.disabled));
  };
  let rendered = false;
  let prevOpen = false;
  let prevHighlighted: string | null = null;
  let prevSelectionVersion = -1;
  const render = () => {
    const api = menu.connect(machine.service, normalizeProps);
    const open = api.open;
    const highlighted = api.highlightedValue;
    const openChanged = open !== prevOpen;
    const selectionChanged = selectionVersion !== prevSelectionVersion;
    const fullSync = !rendered || openChanged || selectionChanged;

    triggers.forEach((el, i) =>
      spreadProps(
        el,
        triggers.length > 1 ? api.getTriggerProps({ value: String(i) }) : api.getTriggerProps(),
      ),
    );
    if (positioner) spreadProps(positioner, api.getPositionerProps());
    if (content) spreadProps(content, api.getContentProps());
    if (!rendered) {
      separators.forEach((el) => spreadProps(el, api.getSeparatorProps()));
    }
    if (fullSync) {
      everyItem.forEach((el) => renderItem(api, el));
    } else if (open && highlighted !== prevHighlighted) {
      for (const value of [prevHighlighted, highlighted]) {
        if (value === null) continue;
        const el = byValue.get(value);
        if (el) renderItem(api, el);
      }
    }
    rendered = true;
    prevOpen = open;
    prevHighlighted = highlighted;
    prevSelectionVersion = selectionVersion;
    root.dataset.state = open ? "open" : "closed";
  };

  // Render once before start so every part has the id Zag looks it up by.
  render();
  const unsubscribe = machine.subscribe(render);
  machine.start();
  root.dataset.ready = "";
  const unstay = stayOnTrigger(root, machine, () => menu.connect(machine.service, normalizeProps));

  return () => {
    unstay();
    content?.removeEventListener("keydown", onContentKeyDown, true);
    unsubscribe();
    machine.stop();
    spreads.forEach((off) => off());
    delete root.dataset.ready;
  };
}
