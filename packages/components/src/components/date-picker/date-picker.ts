import { getLocalTimeZone, parseDate, today } from "@internationalized/date";
import * as datePicker from "@zag-js/date-picker";
import { VanillaMachine, normalizeProps, spreadProps as zagSpreadProps, type Attrs } from "@zag-js/vanilla";
import { part, parts, type Cleanup } from "@/lib/eris/mount";
import { stayOnTrigger } from "@/lib/eris/overlay";
import { positioningFrom } from "@/lib/eris/positioning";

export function createDatePicker(root: HTMLElement): Cleanup {
  const data = root.dataset;
  const fields = parts<HTMLInputElement>(root, "hidden-input");
  const range = data.selectionMode === "range";
  const done = part<HTMLButtonElement>(root, "done");
  const prompt = part(root, "prompt");
  const trigger = part(root, "trigger")!;
  const text = part(root, "value-text")!;
  const control = part(root, "control")!;
  const clear = part(root, "clear-trigger")!;
  const positioner = part(root, "positioner")!;
  const content = part(root, "content")!;
  const prev = part(root, "prev-trigger")!;
  const next = part(root, "next-trigger")!;
  const month = part(root, "month");
  const monthSelect = part<HTMLSelectElement>(root, "month-select");
  const yearSelect = part<HTMLSelectElement>(root, "year-select");
  const table = part<HTMLTableElement>(root, "table")!;
  const headers = table.querySelectorAll("th");
  const cells = table.querySelectorAll("td");
  const buttons = Array.from(cells, (cell) => cell.querySelector("button")!);
  let headersReady = false;
  let shownYear: number | undefined;
  let shownMonth: number | undefined;
  const tryParseDate = (value: string) => {
    if (!value) return null;
    try {
      return parseDate(value);
    } catch {
      return null;
    }
  };
  const readDates = () =>
    fields.flatMap((field) => {
      const parsed = tryParseDate(field.value);
      return parsed ? [parsed] : [];
    });
  const readCommitted = () => {
    const dates = readDates();
    return range && dates.length !== 2 ? [] : dates;
  };
  const required = data.required !== undefined;
  const readOnly = data.readOnly === "true";
  const invalid = data.invalidField === "true";
  const timeZone = getLocalTimeZone();
  const latest = yearSelect ? today(timeZone) : undefined;
  const machine = new VanillaMachine(datePicker.machine, {
    id: data.erisId!,
    ids: { trigger: trigger.id },
    defaultValue: readCommitted(),
    timeZone,
    min: yearSelect ? parseDate("1900-01-01") : undefined,
    max: latest,
    disabled: fields[0]!.disabled,
    required,
    readOnly,
    invalid,
    selectionMode: range ? "range" : "single",
    fixedWeeks: true,
    closeOnSelect: !range,
    translations: { clearTrigger: `Clear ${data.label}` },
    positioning: { ...positioningFrom(data, "bottom-start"), overlap: true },
    onValueChange({ value }) {
      // Keep the last complete range in the form until both endpoints are chosen.
      if (range && value.length === 1) return;
      const changed = fields.filter((field, index) => {
        const iso = value[index]?.toString() ?? "";
        if (field.value === iso) return false;
        field.value = iso;
        return true;
      });
      for (const field of changed) field.dispatchEvent(new Event("change", { bubbles: true }));
    },
  });

  const connect = () => datePicker.connect(machine.service, normalizeProps);
  // When replacing a completed range, Zag keeps keyboard focus on the previous start.
  const restart = (event: MouseEvent) => {
    const button = event.target instanceof Element && event.target.closest("button");
    if (!button || !button.dataset.value || event.defaultPrevented) return;
    const api = connect();
    const date = tryParseDate(button.dataset.value);
    if (api.value.length === 2 && date) api.setFocusedValue(date);
  };
  // Zag focuses days with preventScroll. Scroll only the panel on short screens.
  const revealDay = (event: FocusEvent) => {
    if (!(event.target instanceof HTMLElement) || content.scrollHeight <= content.clientHeight) return;
    const panel = content.getBoundingClientRect();
    const day = event.target.getBoundingClientRect();
    if (day.top < panel.top) content.scrollTop += day.top - panel.top - 2;
    else if (day.bottom > panel.bottom) content.scrollTop += day.bottom - panel.bottom + 2;
  };
  const finish = () => {
    connect().setOpen(false);
    trigger.focus();
  };
  // spreadProps returns a cleanup that removes the listeners it added. Keep the latest per element.
  const spreads = new Map<HTMLElement, () => void>();
  const spreadProps = (el: HTMLElement, attrs: Attrs) => {
    spreads.set(el, zagSpreadProps(el, attrs));
  };
  const render = () => {
    const api = connect();
    const choosingEnd = range && api.value.length === 1;
    if (!api.open && choosingEnd) {
      const committed = readDates();
      // Escape can leave Zag waiting for the second date even after restoring a pair.
      machine.context.set("activeIndex", 0);
      if (committed.length === 2) api.setValue(committed);
      else api.clearValue({ focus: false });
    } else if (prompt && done) {
      done.disabled = api.value.length !== 2;
      const instruction = choosingEnd
        ? "Choose an end date"
        : api.valueAsString.join(" to ") || "Choose a start date";
      if (prompt.textContent !== instruction) prompt.textContent = instruction;
    }
    spreadProps(root, api.getRootProps());
    spreadProps(control, api.getControlProps());
    spreadProps(trigger, { ...api.getTriggerProps(), "aria-haspopup": "dialog" });
    spreadProps(clear, {
      ...api.getClearTriggerProps(),
      hidden: fields[0]!.disabled || readOnly || !api.value.length,
    });
    spreadProps(positioner, api.getPositionerProps());
    spreadProps(content, { ...api.getContentProps(), role: "dialog" });
    text.textContent = api.valueAsString.join(" to ") || text.dataset.placeholder!;
    text.toggleAttribute("data-placeholder-shown", !api.value.length);
    if (!api.open) return;

    spreadProps(prev, api.getPrevTriggerProps());
    spreadProps(next, api.getNextTriggerProps());
    if (month) month.textContent = api.visibleRangeText.start;
    if (monthSelect && yearSelect && latest) {
      const { start } = api.visibleRange;
      if (!yearSelect.length) {
        for (const { label, value } of api.getYears().reverse())
          yearSelect.add(new Option(label, String(value)));
        for (const { label, value } of api.getMonths({ format: "long" }))
          monthSelect.add(new Option(label, String(value)));
      }
      if (start.year !== shownYear || start.month !== shownMonth) {
        const yearChanged = start.year !== shownYear;
        spreadProps(monthSelect, api.getMonthSelectProps());
        spreadProps(yearSelect, api.getYearSelectProps());
        monthSelect.value = String(start.month);
        yearSelect.value = String(start.year);
        if (yearChanged) {
          for (const option of Array.from(monthSelect.options)) {
            option.disabled = start.year === latest.year && Number(option.value) > latest.month;
          }
        }
        shownYear = start.year;
        shownMonth = start.month;
      }
    }
    spreadProps(table, api.getTableProps());
    if (!headersReady) {
      headersReady = true;
      api.weekDays.forEach((day, index) => {
        headers[index]!.textContent = day.short;
        headers[index]!.abbr = day.long;
      });
    }
    api.weeks.flat().forEach((value, index) => {
      const cell = cells[index]!;
      const button = buttons[index]!;
      spreadProps(cell, api.getDayTableCellProps({ value }));
      spreadProps(button, api.getDayTableCellTriggerProps({ value }));
      const label = String(value.day);
      if (button.textContent !== label) button.textContent = label;
    });
  };

  const form = fields[0]!.form;
  // A later listener can cancel the reset before the browser runs its default action.
  let resetTimer: number | undefined;
  const reset = (event: Event) => {
    resetTimer = window.setTimeout(() => {
      if (event.defaultPrevented || !root.isConnected) return;
      const api = connect();
      if (api.open) api.setOpen(false);

      // Back navigation can restore a selection different from the native reset defaults.
      const defaults = readCommitted();
      if (defaults.length) api.setValue(defaults);
      else api.clearValue({ focus: false });
      api.setFocusedValue(defaults[0] ?? today(timeZone));
    });
  };

  render();
  const unsubscribe = machine.subscribe(render);
  machine.start();
  table.addEventListener("focusin", revealDay);
  if (range) table.addEventListener("click", restart, true);
  done?.addEventListener("click", finish);
  form?.addEventListener("reset", reset);
  root.dataset.ready = "";
  const unstay = stayOnTrigger(root, machine, () => datePicker.connect(machine.service, normalizeProps));
  return () => {
    unstay();
    window.clearTimeout(resetTimer);
    form?.removeEventListener("reset", reset);
    table.removeEventListener("focusin", revealDay);
    table.removeEventListener("click", restart, true);
    done?.removeEventListener("click", finish);
    unsubscribe();
    machine.stop();
    spreads.forEach((off) => off());
    delete root.dataset.ready;
  };
}
