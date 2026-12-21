import * as combobox from "@zag-js/combobox";
import { VanillaMachine, normalizeProps, spreadProps as zagSpreadProps, type Attrs } from "@zag-js/vanilla";
import { part, parts, type Cleanup } from "@/lib/eris/mount";
import { stayOnTrigger } from "@/lib/eris/overlay";
import { positioningFrom } from "@/lib/eris/positioning";

interface Choice {
  value: string;
  label: string;
  disabled: boolean;
}

const INPUT_BEHAVIORS = new Set(["autohighlight", "autocomplete", "none"]);

/** Start a Zag combobox machine for one [data-eris="combobox"] root. Returns its cleanup. */
export function createCombobox(root: HTMLElement): Cleanup {
  const data = root.dataset;
  const hidden = part<HTMLInputElement>(root, "hidden-input");
  const label = part(root, "label");
  const control = part(root, "control");
  const input = part<HTMLInputElement>(root, "input");
  const trigger = part<HTMLButtonElement>(root, "trigger");
  const clearTrigger = part<HTMLButtonElement>(root, "clear-trigger");
  const positioner = part(root, "positioner");
  const content = part(root, "content");
  const groups = parts(root, "group");
  const itemEls = parts(root, "item");
  const customEmpty = part(root, "empty");
  const fallbackEmpty = part(root, "empty-fallback");
  const empty = customEmpty ?? fallbackEmpty;
  if (customEmpty && fallbackEmpty) fallbackEmpty.hidden = true;

  // Read once: Zag rewrites data-value, data-disabled and data-state on every render.
  const optionOf = new Map<HTMLElement, Choice>(
    itemEls.map((el) => {
      const text = el.querySelector('[data-part="item-text"]') ?? el;
      const value = el.dataset.value!;
      return [
        el,
        { value, label: text.textContent?.trim() || value, disabled: el.dataset.itemDisabled !== undefined },
      ];
    }),
  );
  const allOptions = [...optionOf.values()];
  const inItem = (name: string) =>
    itemEls.flatMap((item) => {
      const el = item.querySelector<HTMLElement>(`[data-part="${name}"]`);
      return el ? [{ el, option: optionOf.get(item)! }] : [];
    });
  const itemTexts = inItem("item-text");
  const itemIndicators = inItem("item-indicator");
  const itemElByValue = new Map(itemEls.map((el) => [optionOf.get(el)!.value, el]));
  const itemTextByValue = new Map(itemTexts.map((entry) => [entry.option.value, entry]));

  // Map each group to its owned items and group label once so filtering can hide empty groups.
  const groupItemsOf = new Map<HTMLElement, HTMLElement[]>(
    groups.map((group) => [group, itemEls.filter((el) => group.contains(el))]),
  );
  const groupLabelOf = new Map<HTMLElement, HTMLElement | null>(
    groups.map((group) => [
      group,
      group.querySelector<HTMLElement>(
        ':scope > [data-part="group-label"], :scope > [data-part="item-group-label"]',
      ),
    ]),
  );

  const makeCollection = (items: Choice[]) =>
    combobox.collection<Choice>({
      items,
      itemToValue: (option) => option.value,
      itemToString: (option) => option.label,
      isItemDisabled: (option) => option.disabled,
    });
  const allCollection = makeCollection(allOptions);
  const start =
    data.defaultValue !== undefined && allCollection.has(data.defaultValue) ? data.defaultValue : null;
  const startLabel = start !== null ? (allCollection.stringify(start) ?? "") : "";

  // Keep the hidden input and visible input aligned with the starting option for form submit and reset.
  if (hidden) {
    hidden.defaultValue = start ?? "";
    hidden.value = start ?? "";
  }
  if (input) {
    input.defaultValue = startLabel;
    input.value = startLabel;
  }

  const disabled = data.disabled !== undefined;
  const required = data.required !== undefined;
  const readOnly = data.readOnly === "true";
  const invalid = data.invalidField === "true";
  const formId = data.form || hidden?.getAttribute("form") || undefined;
  const inputBehavior = INPUT_BEHAVIORS.has(data.inputBehavior ?? "")
    ? (data.inputBehavior as "autohighlight" | "autocomplete" | "none")
    : "autohighlight";

  // Zag moves the fixed list after the browser has painted a scroll, so it trails the input. Pinned to the
  // control with CSS anchor positioning, the list scrolls in the same frame. Zag still picks its place.
  const pinToControl = () => {
    if (!control || !positioner) return;
    // An offsetParent means a transformed ancestor holds the list, which then scrolls with the page already.
    const pinned = CSS.supports("anchor-scope", "all") && !positioner.offsetParent;
    positioner.toggleAttribute("data-pinned", pinned);
    if (!pinned) return;
    const { style } = positioner;
    const at = control.getBoundingClientRect();
    style.setProperty("--pin-x", `${parseFloat(style.getPropertyValue("--x")) - at.left}px`);
    style.setProperty("--pin-y", `${parseFloat(style.getPropertyValue("--y")) - at.top}px`);
  };

  let visibleValues = new Set(allOptions.map((option) => option.value));
  let activeCollection = allCollection;
  let filterVersion = 0;
  let lastValue = start ?? "";

  const setFiltered = (items: Choice[]) => {
    const nextValues = new Set(items.map((option) => option.value));
    const unchanged =
      nextValues.size === visibleValues.size && items.every((option) => visibleValues.has(option.value));
    if (unchanged) return false;
    visibleValues = nextValues;
    filterVersion++;
    activeCollection = items.length === allOptions.length ? allCollection : makeCollection(items);
    machine.updateProps({ collection: activeCollection });
    return true;
  };

  const machine = new VanillaMachine(combobox.machine as combobox.Machine<Choice>, {
    id: data.erisId!,
    collection: allCollection,
    defaultValue: start === null ? [] : [start],
    defaultInputValue: startLabel,
    form: formId,
    disabled,
    required,
    readOnly,
    invalid,
    placeholder: input?.getAttribute("placeholder") || undefined,
    loopFocus: data.loopFocus === "true",
    openOnClick: data.openOnClick !== "false",
    inputBehavior,
    selectionBehavior: "replace",
    allowCustomValue: false,
    positioning: {
      ...positioningFrom(data, "bottom-start"),
      async updatePosition({ updatePosition }) {
        await updatePosition();
        pinToControl();
      },
    },
    onInputValueChange({ inputValue, reason }) {
      if (reason === "input-change") {
        const query = inputValue.trim().toLowerCase();
        const matches = query
          ? allOptions.filter((option) => option.label.toLowerCase().includes(query))
          : allOptions;
        const changed = setFiltered(matches);
        if (!changed && inputBehavior === "autohighlight" && matches.length > 0) {
          if (!machine.context.get("highlightedValue")) {
            const first = activeCollection.firstValue;
            if (first) machine.context.set("highlightedValue", first);
          }
        }
      } else {
        setFiltered(allOptions);
      }
    },
    onOpenChange({ open }) {
      if (!open) {
        setFiltered(allOptions);
        const currentValue = machine.context.get("value")[0] ?? null;
        const expectedLabel = currentValue !== null ? (allCollection.stringify(currentValue) ?? "") : "";
        if (machine.context.get("inputValue") !== expectedLabel) {
          machine.context.set("inputValue", expectedLabel);
        }
      }
    },
    onValueChange({ value }) {
      const next = value[0] ?? "";
      if (hidden) hidden.value = next;
      if (next !== lastValue) {
        lastValue = next;
        hidden?.dispatchEvent(new Event("change", { bubbles: true }));
      }
    },
  });

  // An aria-label on the input names a combobox that has no ComboboxLabel.
  const ariaLabel = input?.getAttribute("aria-label");
  // Zag never sets aria-describedby on the input, so linking the hint and error once is enough.
  // The Set keeps a second mount of the same root from adding the ids twice.
  const describedByIds = [
    input?.getAttribute("aria-describedby"),
    part(root, "description")?.id,
    part(root, "error")?.id,
  ];
  const describedBy = [...new Set(describedByIds.join(" ").split(" ").filter(Boolean))].join(" ");
  if (input && describedBy) input.setAttribute("aria-describedby", describedBy);

  const syncValidity = (selectedValue: string, inputValue: string) => {
    if (!input || !required) return;
    if (!selectedValue && inputValue.length > 0) {
      input.setCustomValidity("Select an option from the list.");
    } else {
      input.setCustomValidity("");
    }
  };

  // spreadProps returns a cleanup that removes the listeners it added. Keep the latest per element.
  const spreads = new Map<HTMLElement, () => void>();
  const spreadProps = (el: HTMLElement, attrs: Attrs) => {
    spreads.set(el, zagSpreadProps(el, attrs));
  };
  let rendered = false;
  let prevOpen = false;
  let prevValue = "";
  let prevHighlighted: string | null = null;
  let prevFilterVersion = -1;
  const render = () => {
    const api = combobox.connect(machine.service, normalizeProps);
    const open = api.open;
    const valueKey = api.value.join("\0");
    const highlighted = api.highlightedValue;
    const openChanged = open !== prevOpen;
    const valueChanged = valueKey !== prevValue;
    const filterChanged = filterVersion !== prevFilterVersion;
    const fullSync = !rendered || openChanged || valueChanged || filterChanged;
    const isEmpty = visibleValues.size === 0;
    spreadProps(root, api.getRootProps());
    if (label) {
      const labelProps = { ...api.getLabelProps() } as Record<string, unknown>;
      // Focus the input without triggering a synthetic input click that opens the list.
      labelProps.onclick = (event: MouseEvent) => {
        event.preventDefault();
        if (!disabled) input?.focus({ preventScroll: true });
      };
      spreadProps(label, labelProps);
    }
    if (control) spreadProps(control, api.getControlProps());
    if (input) {
      const { name: _name, value: inputVal, ...inputProps } = api.getInputProps() as Record<string, unknown>;
      if (ariaLabel) inputProps["aria-label"] = ariaLabel;
      // Native form validation can focus the input right as an outside click sets the machine to closed.idle.
      const zagOnInput = inputProps.oninput as ((event: Event) => void) | undefined;
      inputProps.oninput = (event: Event) => {
        if (machine.state.get() === "closed.idle") machine.service.send({ type: "INPUT.FOCUS" });
        zagOnInput?.(event);
      };
      const zagOnKeyDown = inputProps.onkeydown as ((event: KeyboardEvent) => void) | undefined;
      inputProps.onkeydown = (event: KeyboardEvent) => {
        if (machine.state.get() === "closed.idle") machine.service.send({ type: "INPUT.FOCUS" });
        zagOnKeyDown?.(event);
      };
      spreadProps(input, inputProps);
      const nextInputValue = String(inputVal ?? "");
      if (input.value !== nextInputValue) input.value = nextInputValue;
      syncValidity(api.value[0] ?? "", nextInputValue);
    }
    if (trigger) spreadProps(trigger, api.getTriggerProps());
    if (clearTrigger) {
      const clearProps = { ...api.getClearTriggerProps() } as Record<string, unknown>;
      if (disabled || readOnly) clearProps.hidden = true;
      spreadProps(clearTrigger, clearProps);
    }
    if (positioner) spreadProps(positioner, api.getPositionerProps());
    if (content) {
      const contentProps = { ...api.getContentProps() } as Record<string, unknown>;
      if (!label) {
        delete contentProps["aria-labelledby"];
        if (ariaLabel) contentProps["aria-label"] = ariaLabel;
      }
      spreadProps(content, contentProps);
    }
    if (!rendered || filterChanged) {
      groups.forEach((group, index) => {
        const id = String(index);
        const groupItems = groupItemsOf.get(group) ?? [];
        const hiddenGroup = groupItems.every((el) => !visibleValues.has(optionOf.get(el)!.value));
        // Manage hidden outside spreadProps so Zag's cached attrs never disagree with skipped renders.
        if (group.hidden !== hiddenGroup) group.hidden = hiddenGroup;
        spreadProps(group, api.getItemGroupProps({ id }));
        if (!rendered) {
          const groupLabel = groupLabelOf.get(group);
          if (groupLabel) spreadProps(groupLabel, api.getItemGroupLabelProps({ htmlFor: id }));
        }
      });
    }
    if (fullSync) {
      itemEls.forEach((el) => {
        const option = optionOf.get(el)!;
        const isHidden = !visibleValues.has(option.value);
        if (el.hidden !== isHidden) el.hidden = isHidden;
        // Also sync the item that just lost highlight while filtered out so data-highlighted clears.
        if (!rendered || !isHidden || option.value === prevHighlighted) {
          spreadProps(el, api.getItemProps({ item: option }));
        }
      });
      itemTexts.forEach(({ el, option }) => {
        if (!rendered || visibleValues.has(option.value) || option.value === prevHighlighted) {
          spreadProps(el, api.getItemTextProps({ item: option }));
        }
      });
      if (!rendered || valueChanged) {
        itemIndicators.forEach(({ el, option }) =>
          spreadProps(el, api.getItemIndicatorProps({ item: option })),
        );
      }
    } else if (open && highlighted !== prevHighlighted) {
      // Include prevHighlighted even if filtered out so stale data-highlighted is cleared.
      for (const value of [prevHighlighted, highlighted]) {
        if (value === null) continue;
        const el = itemElByValue.get(value);
        if (el) spreadProps(el, api.getItemProps({ item: optionOf.get(el)! }));
        const text = itemTextByValue.get(value);
        if (text) spreadProps(text.el, api.getItemTextProps({ item: text.option }));
      }
    }
    if (empty && empty.hidden !== !isEmpty) empty.hidden = !isEmpty;
    rendered = true;
    prevOpen = open;
    prevValue = valueKey;
    prevHighlighted = highlighted;
    prevFilterVersion = filterVersion;
    root.dataset.state = open ? "open" : "closed";
  };

  // Zag's combobox does not listen for form resets, so sync both wrapped and form-linked resets.
  const linkedForm =
    hidden?.form ?? (formId ? (document.getElementById(formId) as HTMLFormElement | null) : null);
  const resetSelection = () => {
    setFiltered(allOptions);
    lastValue = start ?? "";
    if (hidden) hidden.value = lastValue;
    if (machine.state.get().startsWith("open")) {
      machine.service.send({ type: "CLOSE", restoreFocus: false });
    }
    machine.service.send({ type: "VALUE.SET", value: start !== null ? [start] : [] });
  };

  // Wait for other form listeners to have a chance to cancel the reset.
  let resetTimer: number | undefined;
  const onReset = (event: Event) => {
    if (event.defaultPrevented) return;
    resetTimer = window.setTimeout(() => {
      if (!event.defaultPrevented) resetSelection();
    });
  };

  // Render once before start so every part has the id Zag looks it up by.
  render();
  const unsubscribe = machine.subscribe(render);
  machine.start();
  linkedForm?.addEventListener("reset", onReset);
  root.dataset.ready = "";
  const unstay = stayOnTrigger(root, machine, () => combobox.connect(machine.service, normalizeProps));

  return () => {
    unstay();
    window.clearTimeout(resetTimer);
    linkedForm?.removeEventListener("reset", onReset);
    unsubscribe();
    machine.stop();
    spreads.forEach((off) => off());
    delete root.dataset.ready;
  };
}
