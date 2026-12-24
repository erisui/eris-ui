/**
 * Astro lifecycle for Eris components.
 *
 * A component's <script> calls mountAll("dialog", createDialog). Every element with
 * data-eris="dialog" gets one machine. Machines are stopped before a view transition
 * swaps the page, then new ones start on the next page, so nothing leaks. A root inside
 * transition:persist keeps its machine while the next page keeps the element.
 */
export type Cleanup = () => void;
export type Factory = (root: HTMLElement) => Cleanup;

const factories = new Map<string, Factory>();
const mounted = new Map<HTMLElement, Cleanup>();
let listening = false;

function mountName(name: string, factory: Factory) {
  document.querySelectorAll<HTMLElement>(`[data-eris="${name}"]`).forEach((root) => {
    if (mounted.has(root)) return;
    // A root that fails is still recorded, so it is not retried on every page load.
    let cleanup: Cleanup = () => {};
    try {
      cleanup = factory(root);
    } catch (error) {
      console.error(`[eris-ui] ${name} failed to mount`, root, error);
    }
    mounted.set(root, cleanup);
  });
}

function unmount(root: HTMLElement, cleanup: Cleanup) {
  mounted.delete(root);
  try {
    cleanup();
  } catch (error) {
    console.error(`[eris-ui] ${root.dataset.eris} failed to clean up`, root, error);
  }
}

function mountEverything() {
  // A root that was removed, or persisted but not kept by the new page, has left the document.
  mounted.forEach((cleanup, root) => {
    if (!root.isConnected) unmount(root, cleanup);
  });
  factories.forEach((factory, name) => mountName(name, factory));
}

function cleanupEverything() {
  mounted.forEach((cleanup, root) => {
    // Astro moves a transition:persist element to the next page as it is, machine included.
    if (!root.closest("[data-astro-transition-persist]")) unmount(root, cleanup);
  });
}

const hasRoot = (nodes: NodeList) =>
  [...nodes].some(
    (n) => n instanceof Element && (n.matches("[data-eris]") || n.querySelector("[data-eris]")),
  );

export function mountAll(name: string, factory: Factory) {
  factories.set(name, factory);
  if (!listening) {
    listening = true;
    // Fires on first load and after each view transition when <ClientRouter /> is used.
    document.addEventListener("astro:page-load", mountEverything);
    document.addEventListener("astro:before-swap", cleanupEverything);
    // A bundled script runs once per page, so HTML that arrives later, such as a server
    // island, is picked up here. A root that is removed gets its cleanup.
    new MutationObserver((records) => {
      if (records.some((r) => hasRoot(r.addedNodes) || hasRoot(r.removedNodes))) mountEverything();
    }).observe(document, { childList: true, subtree: true });
  }
  // Pages without view transitions never fire astro:page-load, so mount now too.
  mountName(name, factory);
}

/**
 * Roots that own parts. A wrapper such as Tooltip marks itself data-eris-wrapper: it sits
 * around another component's trigger and must not take that trigger away from its owner.
 */
const OWNER = "[data-eris]:not([data-eris-wrapper])";

/**
 * A part belongs to its nearest Eris root of any kind. A Dialog inside a Tabs panel
 * has its own "trigger" and "content" parts, and Tabs must not claim them.
 * A part marked data-eris-for="sheet" belongs to its nearest root of that name instead, so a
 * SheetClose works inside Tabs and a Menu does not claim a SheetTrigger.
 */
const ownedBy = (el: HTMLElement, root: HTMLElement) => {
  const name = el.dataset.erisFor;
  return el.parentElement?.closest(name ? `[data-eris="${name}"]` : OWNER) === root;
};

/** Find a part that belongs to this root, not to a component nested inside it. */
export function part<T extends HTMLElement = HTMLElement>(root: HTMLElement, name: string): T | null {
  for (const el of root.querySelectorAll<T>(`[data-part="${name}"]`)) {
    if (ownedBy(el, root)) return el;
  }
  return null;
}

/** Same as part(), for parts that can appear more than once (several triggers). */
export function parts<T extends HTMLElement = HTMLElement>(root: HTMLElement, name: string): T[] {
  return [...root.querySelectorAll<T>(`[data-part="${name}"]`)].filter((el) => ownedBy(el, root));
}
