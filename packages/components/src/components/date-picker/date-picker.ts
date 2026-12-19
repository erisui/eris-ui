import { getLocalTimeZone, parseDate, today } from "@internationalized/date";
import * as datePicker from "@zag-js/date-picker";
import { VanillaMachine, normalizeProps, spreadProps } from "@zag-js/vanilla";
import { part, type Cleanup } from "@/lib/eris/mount";
import { positioningFrom } from "@/lib/eris/positioning";

export function createDatePicker(root: HTMLElement): Cleanup {
  const data = root.dataset;
  const hidden = part<HTMLInputElement>(root, "hidden-input")!;
  const trigger = part(root, "trigger")!;
  const text = part(root, "value-text")!;
  const control = part(root, "control")!;
  const clear = part(root, "clear-trigger")!;
  const positioner = part(root, "positioner")!;
  const content = part(root, "content")!;
  const prev = part(root, "prev-trigger")!;
  const next = part(root, "next-trigger")!;
  const month = part(root, "month")!;
  const table = part<HTMLTableElement>(root, "table")!;
  const headers = table.querySelectorAll("th");
  const cells = table.querySelectorAll("td");
  const initial = data.defaultValue ? [parseDate(data.defaultValue)] : [];
  const timeZone = getLocalTimeZone();
  const machine = new VanillaMachine(datePicker.machine, {
    id: data.erisId!,
    ids: { trigger: trigger.id },
    defaultValue: initial,
    timeZone,
    disabled: hidden.disabled,
    fixedWeeks: true,
    translations: { clearTrigger: `Clear ${data.label}` },
    positioning: positioningFrom(data, "bottom-start"),
    onValueChange({ value }) {
      const iso = value[0]?.toString() ?? "";
      if (hidden.value === iso) return;
      hidden.value = iso;
      hidden.dispatchEvent(new Event("change", { bubbles: true }));
    },
  });

  const connect = () => datePicker.connect(machine.service, normalizeProps);
  const render = () => {
    const api = connect();
    spreadProps(root, api.getRootProps());
    spreadProps(control, api.getControlProps());
    spreadProps(trigger, api.getTriggerProps());
    spreadProps(clear, api.getClearTriggerProps());
    spreadProps(positioner, api.getPositionerProps());
    spreadProps(content, api.getContentProps());
    text.textContent = api.valueAsString[0] ?? text.dataset.placeholder!;
    text.toggleAttribute("data-placeholder-shown", !api.value.length);
    if (!api.open) return;

    spreadProps(prev, api.getPrevTriggerProps());
    spreadProps(next, api.getNextTriggerProps());
    month.textContent = api.visibleRangeText.start;
    spreadProps(table, api.getTableProps());
    api.weekDays.forEach((day, index) => {
      headers[index]!.textContent = day.short;
      headers[index]!.abbr = day.long;
    });
    api.weeks.flat().forEach((value, index) => {
      const cell = cells[index]!;
      const button = cell.querySelector("button")!;
      spreadProps(cell, api.getDayTableCellProps({ value }));
      spreadProps(button, api.getDayTableCellTriggerProps({ value }));
      button.textContent = String(value.day);
    });
  };

  const form = hidden.form;
  // A later listener can cancel the reset before the browser runs its default action.
  let resetTimer: number | undefined;
  const reset = (event: Event) => {
    resetTimer = window.setTimeout(() => {
      if (event.defaultPrevented || !root.isConnected) return;
      const api = connect();
      if (api.open) api.setOpen(false);
      hidden.value = data.defaultValue ?? "";
      api.setValue(initial);
      api.setFocusedValue(initial[0] ?? today(timeZone));
    });
  };

  render();
  const unsubscribe = machine.subscribe(render);
  machine.start();
  form?.addEventListener("reset", reset);
  root.dataset.ready = "";
  return () => {
    window.clearTimeout(resetTimer);
    form?.removeEventListener("reset", reset);
    unsubscribe();
    machine.stop();
    delete root.dataset.ready;
  };
}
