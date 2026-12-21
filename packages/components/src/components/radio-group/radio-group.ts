import * as radioGroup from "@zag-js/radio-group";
import { VanillaMachine, normalizeProps, spreadProps as zagSpreadProps, type Attrs } from "@zag-js/vanilla";
import { part, parts, type Cleanup } from "@/lib/eris/mount";

/** One RadioGroupItem, read once: Zag rewrites data-disabled and the input's state on every render. */
interface RadioItemPart {
  el: HTMLElement;
  value: string;
  disabled: boolean;
  input: HTMLInputElement | null;
  control: HTMLElement | null;
  text: HTMLElement | null;
}

/** Keys that change the checked radio, blocked while the group is read-only. */
const CHANGE_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "]);

/** Start a Zag radio-group machine for one [data-eris="radio-group"] root. Returns its cleanup. */
export function createRadioGroup(root: HTMLElement): Cleanup {
  const data = root.dataset;
  const label = part(root, "label");
  const items: RadioItemPart[] = parts(root, "item").map((el) => ({
    el,
    value: el.dataset.value!,
    disabled: el.dataset.itemDisabled !== undefined,
    input: el.querySelector<HTMLInputElement>('[data-part="item-hidden-input"]'),
    control: el.querySelector<HTMLElement>('[data-part="item-control"]'),
    text: el.querySelector<HTMLElement>('[data-part="item-text"]'),
  }));
  const readOnly = data.readOnly === "true";

  // A browser that restored the form after a reload has already checked the restored option.
  const start =
    items.find((item) => item.input?.checked)?.value ??
    items.find((item) => item.value === data.defaultValue)?.value ??
    null;
  // A native form reset goes back to defaultChecked and Zag's reset to defaultValue, so they must agree.
  // After this, Zag checks the inputs itself whenever the value changes.
  for (const item of items) {
    if (!item.input) continue;
    item.input.defaultChecked = item.value === start;
    item.input.checked = item.value === start;
  }

  const machine = new VanillaMachine(radioGroup.machine, {
    id: data.erisId!,
    defaultValue: start,
    name: data.name,
    form: data.form,
    orientation: data.orientation === "horizontal" ? "horizontal" : "vertical",
    disabled: data.disabled !== undefined,
    readOnly,
    required: data.required !== undefined,
    invalid: data.invalidField === "true",
  });

  // spreadProps returns a cleanup that removes the listeners it added. Keep the latest per element.
  const spreads = new Map<HTMLElement, () => void>();
  const spreadProps = (el: HTMLElement, attrs: Attrs) => {
    spreads.set(el, zagSpreadProps(el, attrs));
  };
  const render = () => {
    const api = radioGroup.connect(machine.service, normalizeProps);
    const { style: _style, ...rootProps } = api.getRootProps();
    spreadProps(root, rootProps);
    // Zag points the group at the label part. Without one, the aria-label names it.
    if (label) spreadProps(label, api.getLabelProps());
    else root.removeAttribute("aria-labelledby");
    for (const item of items) {
      spreadProps(item.el, api.getItemProps(item));
      if (item.control) spreadProps(item.control, api.getItemControlProps(item));
      if (item.text) spreadProps(item.text, api.getItemTextProps(item));
      if (!item.input) continue;
      // Zag disables every input while read-only, which drops the value from the form and the
      // group from the tab order. Read-only only blocks changes, through onKeyDown below.
      const { style: _inputStyle, disabled: _disabled, ...inputProps } = api.getItemHiddenInputProps(item);
      spreadProps(item.input, inputProps);
      item.input.disabled = api.getItemState(item).disabled;
    }
  };

  // Arrow keys reach Zag as a click on the next radio, which Zag cancels while read-only. Blocking
  // the keys as well keeps focus on the checked option instead of moving it to one that cannot be chosen.
  const onKeyDown = (event: KeyboardEvent) => {
    if (CHANGE_KEYS.has(event.key) && items.some((item) => item.input === event.target))
      event.preventDefault();
  };

  // Zag resets the group with the <form> around it. One linked through `form` needs its own listener.
  // A later listener can cancel the reset before the browser runs its default action.
  const linkedForm = data.form ? document.getElementById(data.form) : null;
  let resetTimer: number | undefined;
  const onReset = (event: Event) => {
    window.clearTimeout(resetTimer);
    resetTimer = window.setTimeout(() => {
      if (event.defaultPrevented || !root.isConnected) return;
      machine.service.send({ type: "SET_VALUE", value: start, isTrusted: true });
    });
  };

  // Render once before start so every part has the id Zag looks it up by.
  render();
  const unsubscribe = machine.subscribe(render);
  machine.start();
  if (readOnly) root.addEventListener("keydown", onKeyDown);
  linkedForm?.addEventListener("reset", onReset);
  root.dataset.ready = "";

  return () => {
    window.clearTimeout(resetTimer);
    root.removeEventListener("keydown", onKeyDown);
    linkedForm?.removeEventListener("reset", onReset);
    unsubscribe();
    machine.stop();
    spreads.forEach((off) => off());
    delete root.dataset.ready;
  };
}
