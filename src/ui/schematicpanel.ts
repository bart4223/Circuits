/**
 * The window of the schematic: it can be pulled larger at its top left corner, and the plan inside
 * can be zoomed and moved like the board.
 */
const SIZE = "circuits.plan.size";

export function schematicPanel(panel: HTMLElement, pick: (id: string) => void): (width: number, height: number, content: string) => void {
  const svg = panel.querySelector("svg")!;
  const grip = panel.querySelector<HTMLElement>(".grip")!;
  let plan = { width: 1, height: 1 };
  /** Zoom and the middle of what is seen, in units of the plan. */
  let view = { k: 1, x: 0.5, y: 0.5 };
  let shown = "";
  let size: { width: number; height: number } | undefined;
  try {
    size = JSON.parse(localStorage.getItem(SIZE) ?? "null") ?? undefined;
  } catch { /* storage may be blocked */ }

  const place = () => {
    const width = plan.width / view.k;
    const height = plan.height / view.k;
    svg.setAttribute("viewBox", `${view.x - width / 2} ${view.y - height / 2} ${width} ${height}`);
  };
  const reset = () => {
    view = { k: 1, x: plan.width / 2, y: plan.height / 2 };
    place();
  };
  /** A size of its own, or none while it is shown large. */
  const resize = () => {
    const own = panel.classList.contains("large") ? undefined : size;
    panel.classList.toggle("sized", !!own);
    panel.style.width = own ? `${own.width}px` : "";
    panel.style.height = own ? `${own.height}px` : "";
  };
  /** Where a pointer is, in units of the plan. */
  const at = (event: MouseEvent) => new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
  const move = (dx: number, dy: number) => {
    // pixels on the screen to units of the plan
    const scale = svg.getScreenCTM()!.a;
    view.x -= dx / scale;
    view.y -= dy / scale;
    place();
  };

  svg.addEventListener("wheel", (event) => {
    event.preventDefault();
    const mouse = event.deltaX === 0 && (event.deltaMode !== 0 || Math.abs(event.deltaY) >= 80);
    if (!(event.ctrlKey || event.metaKey || mouse)) return move(-event.deltaX, -event.deltaY);
    const before = at(event);
    const k = Math.min(8, Math.max(0.5, view.k * Math.exp(-event.deltaY * (mouse && !event.ctrlKey ? 0.0015 : 0.01))));
    // the point under the pointer stays where it is
    view.x = before.x + (view.x - before.x) * (view.k / k);
    view.y = before.y + (view.y - before.y) * (view.k / k);
    view.k = k;
    place();
  }, { passive: false });

  let held: { x: number; y: number; moved: boolean } | undefined;
  /** A drag ends with a click that must not select anything. */
  let dragged = false;
  svg.addEventListener("pointerdown", (event) => {
    held = { x: event.clientX, y: event.clientY, moved: false };
    dragged = false;
  });
  svg.addEventListener("pointermove", (event) => {
    if (!held || !event.buttons) return;
    const dx = event.clientX - held.x;
    const dy = event.clientY - held.y;
    if (!held.moved) {
      if (Math.hypot(dx, dy) < 4) return;
      held.moved = dragged = true;
      svg.setPointerCapture(event.pointerId);
    }
    move(dx, dy);
    held.x = event.clientX;
    held.y = event.clientY;
  });
  svg.addEventListener("pointerup", () => (held = undefined));
  svg.addEventListener("click", (event) => {
    const part = (event.target as Element).closest<SVGGElement>("[data-part]");
    if (part && !dragged) pick(part.dataset.part!);
  });
  svg.addEventListener("dblclick", reset);

  grip.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    grip.setPointerCapture(event.pointerId);
    // the bottom right corner stays
    const box = panel.getBoundingClientRect();
    const room = panel.parentElement!.getBoundingClientRect();
    panel.classList.remove("large");
    const drag = (e: PointerEvent) => {
      size = {
        width: Math.round(Math.min(room.width - 20, Math.max(220, box.right - e.clientX))),
        height: Math.round(Math.min(room.height - 20, Math.max(150, box.bottom - e.clientY))),
      };
      resize();
    };
    const done = () => {
      grip.removeEventListener("pointermove", drag);
      try { localStorage.setItem(SIZE, JSON.stringify(size ?? null)); } catch { /* storage may be blocked */ }
    };
    grip.addEventListener("pointermove", drag);
    grip.addEventListener("lostpointercapture", done, { once: true });
  });
  panel.querySelector("#enlarge")!.addEventListener("click", () => {
    panel.classList.toggle("large");
    resize();
    reset();
  });
  resize();

  return (width, height, content) => {
    plan = { width, height };
    svg.innerHTML = content;
    // other parts make another plan, which is shown as a whole again
    const parts = [...svg.querySelectorAll<SVGGElement>("[data-part]")].map((p) => p.dataset.part).sort().join();
    if (parts !== shown) reset();
    else place();
    shown = parts;
  };
}
