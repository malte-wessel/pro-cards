// Test harness: mounts card configs into #root over the docs' HA shim and records side effects.
import { defineElements } from "../../docs/.vitepress/theme/ha-shim/elements.ts";
import * as hassMod from "../../docs/.vitepress/theme/ha-shim/hass.ts";
import { world as shimWorld } from "../../docs/.vitepress/theme/ha-shim/world.ts";
import type {
  CardConfigBase,
  GridOptions,
  HassEntity,
  HomeAssistant,
} from "../../src/shared/ha.ts";
import { cellSize } from "../../docs/.vitepress/theme/grid.ts";
import "../../src/index.ts";
import "../../docs/.vitepress/theme/ha.css";

// ----- the API the harness exposes on `window.pc` (tests drive it through page.evaluate) -----

export interface MountOptions {
  theme?: string; // light | dark (the mode)
  skin?: string; // a Home Assistant theme from ha.css, e.g. "graphite"; default when empty
  width?: number | string;
  fullWidth?: boolean;
  // where the card sits: "grid" (a sections grid, the default: fixed rows give the cell a height,
  // an auto cell stretches to its grid row) or null for a masonry view or a vertical stack, where
  // `grid_options` is ignored and the card keeps the height of its content
  layout?: string | null;
  // states of the case's own, set before the cards are built and put back by the next reset: an
  // entity's state and attributes, or (with `like`) a new entity as a copy of another, its history
  // drawn as that one's; `ago` sets the last change, in minutes before now
  states?: Record<string, StateOverride>;
}
// a section of a dashboard, as Home Assistant's sections view takes it
export interface ViewSection {
  column_span?: number;
  cards?: CardConfigBase[];
}
export interface StateOverride {
  state?: string | number;
  attributes?: Record<string, unknown>;
  like?: string;
  ago?: number;
}
export interface ServiceCall {
  domain: string;
  service: string;
  data: Record<string, unknown>;
  target: unknown;
}
export type HarnessEvent =
  | { type: "more-info"; entityId: string }
  | { type: "location-changed"; path: string }
  | { type: "notification"; message: string }
  | { type: "haptic"; kind: string };
// the slice of the docs shim's demo world the tests touch
export interface ShimWorld {
  states: Record<string, HassEntity>;
  get(id: string): HassEntity | undefined;
  set(id: string, state?: string, attributes?: Record<string, unknown>): void;
  subscribe(fn: () => void): () => void;
  history(ids: string[], start: number, end: number): Record<string, { s: string; lu: number }[]>;
  stop(): void;
  defs: Record<string, object>;
  forget(): void;
}
// what every mounted card element offers
export interface CardElement extends HTMLElement {
  setConfig(config: unknown): void;
  hass: HomeAssistant;
  getGridOptions(): GridOptions;
  getCardSize(): number;
  _render(): void;
}
export interface PcApi {
  mount(cfgOrList: CardConfigBase | CardConfigBase[], opts?: MountOptions): number;
  // a dashboard: its sections laid out as a sections view as wide as opts.width
  mountView(sections: ViewSection[], opts?: MountOptions): number;
  settled(): Promise<boolean>;
  world: ShimWorld;
  hass: typeof hassMod;
  calls: ServiceCall[];
  // the websocket messages the cards sent (hass.callWS), in order
  ws: Record<string, unknown>[];
  events: HarnessEvent[];
  // what reached window.onerror since the last reset, the browser's own reports too (a
  // "ResizeObserver loop" error is one: it never reaches the console)
  errors: string[];
  actions: unknown[];
  snapshot(): HomeAssistant;
  // the frontend language the mounted cards see (hass.locale.language), default en-GB
  setLanguage(language: string): void;
  // the logged-in user the mounted cards see (hass.user), by id; null logs out. Default demo-malte
  setUser(id: string | null): void;
  // whether that user is an administrator (default true)
  setAdmin(admin: boolean): void;
  root: HTMLElement;
  card(i?: number): CardElement;
  // every card on show, through layout cards to the cards inside them
  cards(): Element[];
  // every service call rejects (the shim does nothing) while on
  failCalls(on: boolean): void;
  // service calls are recorded but their effect waits for release()
  holdCalls(on: boolean): void;
  release(): void;
  reset(): void;
}

declare global {
  interface Window {
    pc: PcApi;
    __pcReady?: boolean;
  }
}

defineElements();

const world = shimWorld as unknown as ShimWorld;
const root = document.getElementById("root")!;
const calls: ServiceCall[] = [];
const ws: Record<string, unknown>[] = [];
const events: HarnessEvent[] = [];
const actions: unknown[] = [];
const errors: string[] = [];
let unsub: (() => void) | null = null;
let language = "en-GB";
let user: string | null = hassMod.DEMO_USER;
let admin = true;
let mounted: CardElement[] = [];
let failing = false,
  holding = false;
let held: (() => void)[] = [];

// wrap callService so tests can assert on it while the shim still applies the effect
const baseSnapshot = hassMod.snapshot;
// the mounted theme as Home Assistant reports it: a new object only when the theme (its mode or
// skin) changes, so the cards measure their text again then and only then
let themes = { darkMode: false },
  themesKey = "";
const themesNow = () => {
  const key = `${root.classList.contains("dark")}:${root.dataset.theme ?? ""}`;
  if (key !== themesKey) {
    themesKey = key;
    themes = { darkMode: root.classList.contains("dark") };
  }
  return themes;
};
const snapshot = (): HomeAssistant => {
  const h: HomeAssistant = baseSnapshot();
  h.locale = { language, time_zone: "server" };
  h.user = user === null ? undefined : { id: user, name: user, is_admin: admin };
  const origWS = h.callWS;
  h.callWS = <T>(msg: Parameters<HomeAssistant["callWS"]>[0]) => {
    ws.push({ ...msg });
    return origWS<T>(msg);
  };
  h.themes = themesNow();
  const orig = h.callService;
  h.callService = (d: string, s: string, data?: Record<string, unknown>, target?: unknown) => {
    calls.push({ domain: d, service: s, data: data || {}, target: target || null });
    if (failing) return Promise.reject(new Error("boom"));
    if (holding)
      return new Promise<void>((resolve) => {
        held.push(() => {
          orig(d, s, data, target);
          resolve();
        });
      });
    return orig(d, s, data, target);
  };
  return h;
};

// the shim plays Home Assistant's part for hass-action (dialogs, services, more-info popup)
hassMod.setActionHass(snapshot);
hassMod.setMoreInfo((entityId: string) => events.push({ type: "more-info", entityId }));
hassMod.wire();
// the sensors hold still: a test's picture never depends on chance or on how long the page has run
// (the visual tests mount case after case into one page)
world.stop();
document.addEventListener("hass-action", (ev) => actions.push((ev as CustomEvent).detail));
document.addEventListener("hass-notification", (ev) =>
  events.push({ type: "notification", message: String((ev as CustomEvent).detail?.message) }),
);
document.addEventListener("haptic", (ev) =>
  events.push({ type: "haptic", kind: String((ev as CustomEvent).detail) }),
);
window.addEventListener("error", (ev) => errors.push(ev.message));
window.addEventListener("location-changed", () =>
  events.push({ type: "location-changed", path: location.pathname }),
);

// what stage() replaced: the entity and its definition before (undefined: there was none)
let staged: [string, HassEntity | undefined, object | undefined][] = [];
const stage = (states: Record<string, StateOverride>) => {
  for (const [id, o] of Object.entries(states)) {
    const base = world.states[o.like ?? id];
    if (!base) throw new Error(`harness: no entity ${o.like ?? id} to stage ${id}`);
    staged.push([id, world.states[id], world.defs[id]]);
    const changed =
      o.ago === undefined ? base.last_changed : new Date(Date.now() - o.ago * 60e3).toISOString();
    world.states[id] = {
      ...base,
      entity_id: id,
      state: o.state === undefined ? base.state : String(o.state),
      attributes: { ...base.attributes, ...o.attributes },
      last_changed: changed,
      last_updated: changed,
    };
    if (o.like) world.defs[id] = { ...world.defs[o.like], id };
  }
  world.forget();
};
const unstage = () => {
  if (!staged.length) return;
  for (const [id, st, def] of staged.reverse()) {
    if (st) world.states[id] = st;
    else delete world.states[id];
    if (def) world.defs[id] = def;
    else delete world.defs[id];
  }
  staged = [];
  world.forget();
};

// a fresh root for a mount: its states, theme and width
const begin = (opts: MountOptions) => {
  unsub?.();
  if (opts.states) stage(opts.states);
  root.textContent = "";
  root.classList.remove("view");
  root.style.removeProperty("--view-cols");
  root.classList.toggle("dark", opts.theme === "dark");
  root.classList.toggle("light", opts.theme === "light");
  if (opts.skin) root.dataset.theme = opts.skin;
  else delete root.dataset.theme;
  root.style.width = opts.width
    ? typeof opts.width === "number"
      ? `${opts.width}px`
      : opts.width
    : "400px";
};
// the cards in their cells, in a section's grid (`full`: a single card takes the whole width)
const place = (
  grid: HTMLElement,
  cfgs: CardConfigBase[],
  opts: MountOptions,
  full: boolean,
): CardElement[] => {
  const els: CardElement[] = [];
  for (const cfg of cfgs) {
    // a Pro card, or a core card the docs shim has as hui-<type>-card
    const raw = String(cfg.type || "").replace(/^custom:/, "");
    const type = customElements.get(raw) ? raw : `hui-${raw}-card`;
    const el = document.createElement(type) as CardElement;
    el.setConfig(JSON.parse(JSON.stringify(cfg)));
    el.hass = snapshot();
    const layout = opts.layout === undefined ? "grid" : opts.layout;
    const cell = document.createElement("div");
    cell.className = layout === "grid" ? "cell" : "cell masonry";
    const g = cellSize(el.getGridOptions?.(), cfg);
    cell.style.gridColumn = `span ${opts.fullWidth === false || !full ? g.columns : 12}`;
    if (layout === "grid" && g.rows !== "auto") {
      cell.style.gridRow = `span ${g.rows}`;
      cell.style.setProperty("--rows", String(g.rows));
      cell.classList.add("fixed");
    }
    cell.appendChild(el);
    grid.appendChild(cell);
    els.push(el);
  }
  return els;
};
const follow = (els: CardElement[]) => {
  mounted = els;
  unsub = world.subscribe(() => {
    const h = snapshot();
    for (const el of els) el.hass = h;
  });
  return els.length;
};

const mount = (cfgOrList: CardConfigBase | CardConfigBase[], opts: MountOptions = {}) => {
  begin(opts);
  const list = Array.isArray(cfgOrList);
  return follow(place(root, list ? cfgOrList : [cfgOrList], opts, !list));
};

// a sections view as Home Assistant lays one out (hui-sections-view): as many columns as fit at
// 320 px (24 px apart), four at most, each 500 px at most and the whole centred; a section takes
// its column_span of them (all of them at most) and sets --column-span, as Home Assistant does,
// its cards in a section's 12-column grid
const VIEW = { min: 320, gap: 24, pad: 16, max: 4 };
const mountView = (sections: ViewSection[], opts: MountOptions = {}) => {
  begin(opts);
  root.classList.add("view");
  const inner = (typeof opts.width === "number" ? opts.width : 400) - 2 * VIEW.pad;
  const cols = Math.max(
    1,
    Math.min(VIEW.max, Math.floor((inner + VIEW.gap) / (VIEW.min + VIEW.gap))),
  );
  root.style.setProperty("--view-cols", String(cols));
  const els: CardElement[] = [];
  for (const sec of sections) {
    const span = Math.min(cols, Math.max(1, Number(sec.column_span) || 1));
    const el = document.createElement("div");
    el.className = "section";
    el.style.gridColumn = `span ${span}`;
    el.style.setProperty("--column-span", String(span));
    root.appendChild(el);
    els.push(...place(el, sec.cards ?? [], { ...opts, fullWidth: false }, false));
  }
  return follow(els);
};

const push = () => {
  const h = snapshot();
  for (const el of mounted) el.hass = h;
};
const setLanguage = (lang: string) => {
  language = lang;
  push();
};
const setUser = (id: string | null) => {
  user = id;
  push();
};
const setAdmin = (on: boolean) => {
  admin = on;
  push();
};

// the cards a mounted card shows: a layout or swipe card's own cards (each inside a hui-card), a
// tile group with its tiles, else itself
const CONTAINERS = ["layout-card-pro", "swipe-card-pro", "popup-card-pro"];
const leaves = (el: Element): Element[] =>
  CONTAINERS.includes(el.localName)
    ? [...(el.shadowRoot?.querySelectorAll("hui-card") ?? [])].flatMap((h) =>
        h.firstElementChild ? leaves(h.firstElementChild) : [],
      )
    : el.localName === "tile-group-card-pro"
      ? [el, ...(el.shadowRoot?.querySelectorAll("tile-card-pro") ?? [])]
      : [el];
const cards = () => [...root.querySelectorAll(".cell > *")].flatMap(leaves);
// a card that has drawn: its ha-card, or a heading / error box (no ha-card of their own)
const drawn = (el: Element) =>
  !!el.shadowRoot?.querySelector("ha-card") ||
  el.localName === "hui-heading-card" ||
  el.classList.contains("hui-error");

// wait until every mounted card has rendered its ha-card and, for history visuals, finished fetching
const settled = async () => {
  for (let i = 0; i < 50; i++) {
    if (cards().every(drawn)) break;
    await new Promise((r) => setTimeout(r, 20));
  }
  // two frames, not a fixed wait: what the cards drew is laid out and painted
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return true;
};

window.pc = {
  mount,
  mountView,
  settled,
  world,
  hass: hassMod,
  calls,
  ws,
  events,
  errors,
  actions,
  snapshot,
  setLanguage,
  setUser,
  setAdmin,
  root,
  card: (i = 0) => root.querySelectorAll(".cell > *")[i] as CardElement,
  cards,
  failCalls: (on) => {
    failing = on;
  },
  holdCalls: (on) => {
    holding = on;
  },
  release: () => {
    const fns = held;
    held = [];
    fns.forEach((fn) => fn());
  },
  reset: () => {
    unstage();
    calls.length = 0;
    ws.length = 0;
    events.length = 0;
    errors.length = 0;
    actions.length = 0;
    mounted = [];
    failing = holding = false;
    held = [];
    user = hassMod.DEMO_USER;
    admin = true;
  },
};
window.__pcReady = true;
