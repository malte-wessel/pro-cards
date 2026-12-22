// The layout card in a browser: its cards in hui-cards, laid out by the view columns its section
// spans (or its own width), with Home Assistant's visibility, seamless surfaces and fixed rows.
import type { Page } from "@playwright/test";
import { test, expect, mount, setState } from "./util";

const LC = "custom:layout-card-pro";
const ec = (
  entity: string,
  view_layout?: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) => ({
  type: "custom:entity-card-pro",
  entity,
  ...(view_layout ? { view_layout } : {}),
  ...extra,
});
const T = "sensor.outdoor_temperature",
  H = "sensor.outdoor_humidity",
  K = "light.kitchen",
  P = "sensor.pressure";

// the boxes of the layout card's items (0 for a hidden one)
const boxes = (page: Page) =>
  page.evaluate(() => {
    const el = window.pc.card(0);
    return [...el.shadowRoot!.querySelectorAll<HTMLElement>(".body .item")].map((it) => {
      const b = it.getBoundingClientRect();
      return {
        x: Math.round(b.x),
        y: Math.round(b.y),
        w: Math.round(b.width),
        h: Math.round(b.height),
      };
    });
  });
const items = async (page: Page) => (await boxes(page)).filter((b) => b.w > 0);
const resize = async (page: Page, width: number) => {
  await page.evaluate((w) => (window.pc.root.style.width = `${w}px`), width);
  await page.waitForTimeout(150);
};

test.describe("layout-card-pro", () => {
  test("lays cards out in columns and tracks", async ({ page }) => {
    await mount(page, { type: LC, columns: 2, cards: [ec(T), ec(H), ec(K)] }, { width: 432 });
    const [a, b, c] = await items(page);
    expect(a.y).toBe(b.y);
    expect(a.w).toBe(b.w);
    expect(c.y).toBeGreaterThan(a.y);
    await mount(
      page,
      { type: LC, columns: ["1fr", "2fr"], gap: 0, cards: [ec(T), ec(H)] },
      { width: 432 },
    );
    const [x, y] = await items(page);
    expect(Math.abs(y.w - 2 * x.w)).toBeLessThanOrEqual(1);
  });

  test("fits as many columns of a minimum width as there is room for, at most columns", async ({
    page,
  }) => {
    const cards = [ec(T), ec(H), ec(K), ec(P), ec(T), ec(H)];
    // 180 px columns, 8 px apart: two in 400 px, five in 1000 px, four when columns says so
    await mount(page, { type: LC, min_column_width: 180, gap: 8, cards }, { width: 400 });
    const perRow = async () => {
      const b = await items(page);
      return b.filter((x) => x.y === b[0].y).length;
    };
    expect(await perRow()).toBe(2);
    expect((await items(page))[0].w).toBeGreaterThanOrEqual(180);
    await resize(page, 1000);
    expect(await perRow()).toBe(5);
    await mount(
      page,
      { type: LC, min_column_width: 180, columns: 4, gap: 8, cards },
      { width: 1000 },
    );
    expect(await perRow()).toBe(4);
    // fewer cards than columns: they keep one column's width, the rest of the row stays empty
    await mount(
      page,
      { type: LC, min_column_width: 180, gap: 8, cards: [ec(T), ec(H)] },
      {
        width: 1000,
      },
    );
    const [a] = await items(page);
    expect(a.w).toBeLessThan(220);
  });

  // Home Assistant keeps the views: the card comes back to the page as it left, while the view
  // around it may still be narrower for a moment than it ends up (#99)
  for (const [how, transient] of [
    [
      "put back into a view still narrow for a frame",
      // the frame's callback lays the card out narrow; the view widens before the observers run
      () => {
        const { root } = window.pc;
        const el = window.pc.card(0);
        const parent = el.parentElement!;
        el.remove();
        root.style.width = "300px";
        parent.appendChild(el);
        requestAnimationFrame(() => (root.style.width = "1000px"));
      },
    ],
    [
      "laid out while the view was narrow, its observer none the wiser",
      async () => {
        const { root } = window.pc;
        root.style.width = "300px";
        await window.pc.card(0).getCardSize!();
        root.style.width = "1000px";
      },
    ],
  ] as const)
    test(`fits its columns again when ${how}`, async ({ page }) => {
      const cards = [ec(T), ec(H), ec(K), ec(P), ec(T)];
      for (const layout of ["grid", "masonry"]) {
        const cfg = { type: LC, layout, columns: 5, min_column_width: 150, gap: 8, cards };
        // (a live clock: a faked one's animation frames are not the browser's)
        await mount(page, cfg, { width: 1000, liveClock: true });
        await page.waitForTimeout(150);
        const columns = async () => new Set((await items(page)).map((b) => b.x)).size;
        expect(await columns()).toBe(5);
        await page.evaluate(transient);
        await page.waitForTimeout(200);
        expect(await columns(), layout).toBe(5);
      }
    });

  test("spans and masonry take the fitted columns; a breakpoint switches it off", async ({
    page,
  }) => {
    await mount(
      page,
      {
        type: LC,
        min_column_width: 180,
        gap: 8,
        cards: [ec(T, { span: "full" }), ec(H), ec(K), ec(P)],
      },
      { width: 1000 },
    );
    const [full, first] = await items(page);
    expect(full.w).toBeGreaterThan(900);
    expect(first.y).toBeGreaterThan(full.y);
    await mount(
      page,
      { type: LC, layout: "masonry", min_column_width: 300, gap: 8, cards: [ec(T), ec(H), ec(K)] },
      { width: 1000 },
    );
    const cols = await page.evaluate(
      () => window.pc.card(0).shadowRoot!.querySelectorAll(".body > .col").length,
    );
    expect(cols).toBe(3);
    // from two view columns (here: the frame's width) back to a count
    await mount(
      page,
      {
        type: LC,
        min_column_width: 180,
        gap: 8,
        breakpoints: { 2: { min_column_width: null, columns: 2 } },
        cards: [ec(T), ec(H), ec(K)],
      },
      { width: 1000 },
    );
    const b = await items(page);
    expect(b.filter((x) => x.y === b[0].y)).toHaveLength(2);
  });

  test("deals a masonry by its minimum width once: no card moved on mount or a new config", async ({
    page,
  }) => {
    const cards = [ec(T), ec(H), ec(K), ec(P), ec(T), ec(H)];
    const cfg = { type: LC, layout: "masonry", min_column_width: 300, gap: 8, cards };
    // every card the layout moves (a card that leaves one column for another is removed there)
    await page.addInitScript(() => {
      (window as unknown as { moved: number }).moved = 0;
      new MutationObserver((list) => {
        for (const m of list)
          for (const n of m.removedNodes)
            if ((n as HTMLElement).classList?.contains("item"))
              (window as unknown as { moved: number }).moved++;
      }).observe(document, { childList: true, subtree: true });
    });
    const moved = () => page.evaluate(() => (window as unknown as { moved: number }).moved);
    await mount(page, cfg, { width: 1000 });
    expect(
      await page.evaluate(
        () => window.pc.card(0).shadowRoot!.querySelectorAll(".body > .col").length,
      ),
    ).toBe(3);
    expect(await moved()).toBe(0);
    // a new config of the same card (the editor's preview): the cards stay where they are
    await page.evaluate(
      (c) => (window.pc.card(0) as unknown as { setConfig(c: unknown): void }).setConfig(c),
      { ...cfg, gap: 12 },
    );
    await page.waitForTimeout(150);
    expect(await moved()).toBe(0);
  });

  test("shrinks a span wider than the grid and moves a start column so the card fits", async ({
    page,
  }) => {
    const cfg = {
      type: LC,
      columns: 2,
      cards: [ec(T, { span: 3 }), ec(H), ec(K, { column: 3 })],
    };
    await mount(page, cfg, { width: 432 });
    const [a, b, c] = await items(page);
    // 400 px inside, two columns: the span of 3 fills the row without overflowing
    expect(a.w).toBe(400);
    expect(b.w).toBe(196);
    // column 3 does not exist: the card goes to the last one
    expect(c.x).toBe(a.x + 196 + 8);
  });

  test("switches its layout at the view columns of its section", async ({ page }) => {
    const cfg = {
      type: LC,
      columns: 1,
      breakpoints: { 2: { columns: 3 } },
      cards: [ec(T), ec(H), ec(K)],
    };
    const xs = async () => new Set((await items(page)).map((b) => b.x)).size;
    await mount(page, cfg, { width: 432 });
    expect(await xs()).toBe(1);
    // Home Assistant's sections view sets --column-span on the section: two view columns
    await page.evaluate(() => window.pc.root.style.setProperty("--column-span", "2"));
    await resize(page, 431);
    expect(await xs()).toBe(3);
  });

  test("counts view columns from its width outside a section", async ({ page }) => {
    const cfg = {
      type: LC,
      columns: 1,
      breakpoints: { 2: { columns: 2 }, 3: { columns: 3 } },
      cards: [ec(T), ec(H), ec(K)],
    };
    const xs = async () => new Set((await items(page)).map((b) => b.x)).size;
    // 400 px inside: one of the sections view's 500 px columns
    await mount(page, cfg, { width: 432 });
    expect(await xs()).toBe(1);
    await resize(page, 700);
    expect(await xs()).toBe(2);
    await resize(page, 1200);
    expect(await xs()).toBe(3);
  });

  test("counts a layout inside a layout by its own width, not its section's span", async ({
    page,
  }) => {
    const inner = {
      type: LC,
      columns: 1,
      breakpoints: { 2: { columns: 2 } },
      cards: [ec(H), ec(K)],
    };
    await mount(page, { type: LC, columns: 2, cards: [ec(T), inner] }, { width: 1100 });
    await page.evaluate(() => window.pc.root.style.setProperty("--column-span", "2"));
    await resize(page, 1099);
    // the inner layout is about 530 px wide: two view columns by its width, side by side
    const inner2 = await page.evaluate(() => {
      const outer = window.pc.card(0).shadowRoot!;
      const nested = outer.querySelectorAll("hui-card")[1].firstElementChild as HTMLElement & {
        _columns?: number;
      };
      return nested._columns;
    });
    expect(inner2).toBe(2);
  });

  test("gives a card the rows it asks for, in the sections grid's row height", async ({ page }) => {
    await mount(
      page,
      { type: LC, columns: 2, gap: 8, cards: [ec(T, { span: [1, 2] }), ec(H)] },
      { width: 432 },
    );
    const [a] = await items(page);
    expect(a.h).toBe(2 * 56 + 8);
    const card = await page.evaluate(() => {
      const hui = window.pc.card(0).shadowRoot!.querySelector("hui-card")!;
      return Math.round(hui.firstElementChild!.getBoundingClientRect().height);
    });
    expect(card).toBe(120);
  });

  test("deals masonry cards to the shortest column, pins first", async ({ page }) => {
    await mount(
      page,
      { type: LC, layout: "masonry", columns: 2, cards: [ec(T), ec(H, { column: 1 }), ec(K)] },
      { width: 432 },
    );
    const cols = await page.evaluate(() =>
      [...window.pc.card(0).shadowRoot!.querySelectorAll(".col")].map((c) => c.children.length),
    );
    expect(cols).toEqual([2, 1]);
  });

  test("leaves no gap for a card Home Assistant hides, and shows it again", async ({ page }) => {
    await setState(page, K, "on").catch(() => {});
    const cfg = {
      type: LC,
      columns: 2,
      cards: [
        ec(K, undefined, { visibility: [{ condition: "state", entity: K, state: "off" }] }),
        ec(T),
        ec(H),
      ],
    };
    await mount(page, cfg, { width: 432 });
    await setState(page, K, "on");
    await page.waitForTimeout(100);
    let r = await items(page);
    expect(r).toHaveLength(2);
    expect(r[0].y).toBe(r[1].y);
    await setState(page, K, "off");
    await page.waitForTimeout(100);
    r = await items(page);
    expect(r).toHaveLength(3);
  });

  test("draws one surface for seamless cards", async ({ page }) => {
    await mount(
      page,
      {
        type: LC,
        columns: 2,
        card_style: "seamless",
        cards: [ec("light.living_room", undefined, { control: "auto" }), ec(H)],
      },
      { width: 432 },
    );
    const look = (theme?: string) =>
      page.evaluate((theme) => {
        if (theme) {
          window.pc.card(0).style.setProperty("--ha-card-background", theme);
          window.pc.card(0).style.setProperty("--ha-card-backdrop-filter", "blur(8px)");
        }
        const card = window.pc.cards()[0] as HTMLElement;
        const cs = getComputedStyle(card.shadowRoot!.querySelector("ha-card")!);
        const body = getComputedStyle(window.pc.card(0).shadowRoot!.querySelector(".body")!);
        const knob = card.shadowRoot!.querySelector(".knob");
        return {
          border: cs.borderTopWidth,
          bg: cs.backgroundColor,
          blur: cs.backdropFilter,
          surface: body.backgroundColor,
          surfaceBlur: body.backdropFilter,
          knob: knob ? getComputedStyle(knob).backgroundColor : null,
        };
      }, theme);
    const opaque = await look();
    expect(opaque.border).toBe("0px");
    // the surface is painted once: the cards paint none of their own, what draws in the surface
    // colour (a slider's knob) still has it
    expect(opaque.bg).toBe("rgba(0, 0, 0, 0)");
    expect(opaque.surface).not.toBe("rgba(0, 0, 0, 0)");
    expect(opaque.knob).toBe(opaque.surface);
    // a translucent theme colour and its blur do not stack over the surface: the surface is the
    // glass, the cards are clear on it
    const glass = await look("rgba(200, 0, 0, 0.4)");
    expect(glass.surface).toBe("rgba(200, 0, 0, 0.4)");
    expect(glass.surfaceBlur).toBe("blur(8px)");
    expect(glass.bg).toBe("rgba(0, 0, 0, 0)");
    expect(glass.blur).toBe("none");
    expect(glass.knob).toBe("rgba(200, 0, 0, 0.4)");
    const [a, b] = await items(page);
    expect(b.x).toBe(a.x + a.w); // no gap: the divider sits between them
  });

  test("a seamless column draws no line below its last shown card", async ({ page }) => {
    await mount(
      page,
      {
        type: LC,
        layout: "masonry",
        columns: 1,
        card_style: "seamless",
        cards: [
          ec(T),
          ec(H),
          ec(K, undefined, { visibility: [{ condition: "state", entity: K, state: "nope" }] }),
        ],
      },
      { width: 432 },
    );
    const lines = await page.evaluate(() =>
      [...window.pc.card(0).shadowRoot!.querySelectorAll(".col > .item")].map((i) => [
        i.classList.contains("off"),
        getComputedStyle(i, "::after").borderBottomWidth,
      ]),
    );
    expect(lines).toEqual([
      [false, "1px"],
      [false, "0px"],
      [true, "0px"],
    ]);
  });

  test("paints a seamless layout inside a seamless one once", async ({ page }) => {
    await mount(
      page,
      {
        type: LC,
        card_style: "seamless",
        cards: [
          ec(H),
          {
            type: LC,
            columns: 2,
            card_style: "seamless",
            cards: [ec("light.living_room", undefined, { control: "auto" }), ec(K)],
          },
        ],
      },
      { width: 432 },
    );
    const look = await page.evaluate(() => {
      const bg = (el: Element) => getComputedStyle(el).backgroundColor;
      const outer = window.pc.card(0).shadowRoot!.querySelector(".body")!;
      const light = window.pc.cards().find((c) => c.shadowRoot!.querySelector(".knob"))!;
      // its hui-card is in the inner layout's shadow root
      const inner = (light.getRootNode() as ShadowRoot).querySelector(".body")!;
      return {
        outer: bg(outer),
        inner: bg(inner),
        knob: bg(light.shadowRoot!.querySelector(".knob")!),
      };
    });
    expect(look.outer).not.toBe("rgba(0, 0, 0, 0)");
    expect(look.inner).toBe("rgba(0, 0, 0, 0)");
    expect(look.knob).toBe(look.outer);
  });

  test("nests layouts", async ({ page }) => {
    await mount(
      page,
      {
        type: LC,
        columns: 2,
        cards: [ec(T), { type: LC, cards: [ec(H), ec(K)], view_layout: {} }],
      },
      { width: 432 },
    );
    expect(await page.evaluate(() => window.pc.cards().map((c) => c.localName))).toEqual([
      "entity-card-pro",
      "entity-card-pro",
      "entity-card-pro",
    ]);
  });

  test("paints its first frame in the columns of its width, a layout inside too", async ({
    page,
  }) => {
    await mount(page, ec(T));
    const inner = {
      type: LC,
      columns: 1,
      breakpoints: { 2: { columns: 2 } },
      cards: [ec(H), ec(K)],
    };
    const cfg = {
      type: LC,
      columns: 1,
      breakpoints: { 3: { columns: 3 } },
      cards: [ec(T), inner, ec(P)],
    };
    const first = await page.evaluate(async (c) => {
      window.pc.reset();
      window.pc.mount(c, { width: 1200 });
      // a frame callback queued before the first frame runs first in the next one: it sees what
      // the first frame painted, before anything the cards queued for the next one
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const outer = window.pc.card(0) as HTMLElement & { _columns?: number };
      const nested = outer.shadowRoot!.querySelectorAll("hui-card")[1]
        .firstElementChild as HTMLElement & { _columns?: number };
      return [outer._columns, nested._columns];
    }, cfg);
    // about 1170 px: three view columns; the inner layout, about 380 px, one
    expect(first).toEqual([3, 1]);
  });

  test("lays a masonry inside a layout out once, without a resize observer error", async ({
    page,
  }) => {
    await mount(page, ec(T));
    const inner = {
      type: LC,
      layout: "masonry",
      columns: 1,
      breakpoints: { 2: { columns: 2 } },
      cards: [ec(H), ec(K), ec(P), ec(T)],
    };
    const cfg = {
      type: LC,
      columns: 1,
      breakpoints: { 3: { columns: 3 } },
      cards: [ec(T), inner, ec(P)],
    };
    const res = await page.evaluate(async (c) => {
      const frames = (n: number) =>
        new Promise<void>((res) => {
          const step = (i: number) => (i ? requestAnimationFrame(() => step(i - 1)) : res());
          step(n);
        });
      // the columns of every relayout of the masonry inside: one at a stale width deals its
      // cards out to columns and back, each move reconnecting a hui-card and its card
      type Lay = { _cfg?: { base: { layout: string } }; _columns?: number; _relayout(): void };
      const proto = customElements.get("layout-card-pro")!.prototype as Lay;
      const orig = proto._relayout;
      const seen: number[] = [];
      proto._relayout = function (this: Lay) {
        orig.call(this);
        if (this._cfg?.base.layout === "masonry" && seen.at(-1) !== this._columns)
          seen.push(this._columns ?? 0);
      };
      const errors: string[] = [];
      const onError = (ev: ErrorEvent) => errors.push(ev.message);
      window.addEventListener("error", onError);
      try {
        window.pc.reset();
        window.pc.mount(c, { width: 1200 });
        await frames(4);
        const mounted = [...seen];
        // across the outer breakpoint and back
        window.pc.root.style.width = "500px";
        await frames(3);
        window.pc.root.style.width = "1200px";
        await frames(3);
        return { mounted, errors };
      } finally {
        proto._relayout = orig;
        window.removeEventListener("error", onError);
      }
    }, cfg);
    expect(res.errors).toEqual([]);
    // the inner masonry is about 380 px wide at 1200 px: one column, never more on the way
    expect(res.mounted).toEqual([1]);
  });

  test("counts its columns from its layout width inside a scaled dialog", async ({ page }) => {
    await mount(page, ec(T));
    const cfg = {
      type: LC,
      columns: 1,
      breakpoints: { 3: { columns: 3 } },
      cards: [ec(T), ec(H), ec(P)],
    };
    const columns = await page.evaluate(async (c) => {
      // a dialog half way through its opening animation
      window.pc.root.style.transform = "scale(0.5)";
      window.pc.reset();
      window.pc.mount(c, { width: 1200 });
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      const columns = (window.pc.card(0) as HTMLElement & { _columns?: number })._columns;
      window.pc.root.style.transform = "";
      return columns;
    }, cfg);
    expect(columns).toBe(3);
  });

  test("hides itself when every card is hidden", async ({ page }) => {
    const cfg = {
      type: LC,
      cards: [ec(K, undefined, { visibility: [{ condition: "state", entity: K, state: "nope" }] })],
    };
    await mount(page, cfg, { width: 432 });
    expect(await page.evaluate(() => window.pc.card(0).hasAttribute("hidden"))).toBe(true);
  });

  test("takes the height of a stretched grid row and of fixed rows, as every card does", async ({
    page,
  }) => {
    const tall = {
      type: "custom:entity-group-card-pro",
      entities: [T, H, K, P, "light.living_room", "light.office"],
      grid_options: { columns: 6 },
    };
    const layout = { type: LC, cards: [ec(T)], grid_options: { columns: 6 } };
    await mount(page, [tall, layout], { width: 432, fullWidth: false });
    const [a, b] = await page.evaluate(() =>
      [0, 1].map((i) => Math.round(window.pc.card(i).getBoundingClientRect().height)),
    );
    expect(b).toBe(a);
    // the card inside fills the layout
    const inner = await page.evaluate(() =>
      Math.round((window.pc.cards()[1] as HTMLElement).getBoundingClientRect().height),
    );
    expect(inner).toBe(a);
    await mount(page, { ...layout, grid_options: { rows: 3 } }, { width: 432 });
    const h = await page.evaluate(() =>
      Math.round(window.pc.cards()[0].getBoundingClientRect().height),
    );
    expect(h).toBe(3 * 56 + 2 * 8);
  });

  test("keeps a heading row at its height and gives a stretched layout's rest to the next row", async ({
    page,
  }) => {
    // two rooms in a swipe card of equal heights: the shorter one is stretched to the taller
    const room = (title: string, entities: string[]) => ({
      type: LC,
      rows: ["auto", "1fr"],
      cards: [
        { type: "custom:heading-card-pro", title },
        { type: "custom:entity-group-card-pro", entities },
      ],
    });
    await mount(
      page,
      {
        type: "custom:swipe-card-pro",
        per_page: 2,
        cards: [
          room("Living room", ["light.living_room", "light.dining_table", "light.office"]),
          room("Kitchen", ["light.kitchen"]),
        ],
      },
      { width: 600 },
    );
    const rooms = await page.evaluate(() =>
      [...window.pc.card(0).shadowRoot!.querySelectorAll<HTMLElement>(".body > .item")].map(
        (item) => {
          const lay = item.querySelector("hui-card")!.firstElementChild!;
          const [head, group] = [...lay.shadowRoot!.querySelectorAll<HTMLElement>(".item")].map(
            (i) => i.getBoundingClientRect(),
          );
          return { head: Math.round(head.height), group: Math.round(group.height) };
        },
      ),
    );
    const [big, small] = rooms;
    // the headings as tall as each other, the kitchen's lights as tall as the living room's
    expect(small.head).toBe(big.head);
    expect(small.group).toBe(big.group);
  });
});
