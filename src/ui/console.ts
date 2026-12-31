/** The console view: a log, one input line with a grey suggestion, and a history. */
import { commonPrefix, complete, execute, suggestion, type Host } from "../core/console.ts";

const KEPT_LINES = 200;
const HEIGHT = 126;
const MIN_HEIGHT = 54;
/** What has to stay of the board above the console. */
const BOARD_HEIGHT = 200;
const STORED = "circuits.console";

/** The grip at the top edge makes the log higher or lower; the height is kept in the browser. */
function resizable(root: HTMLElement, log: HTMLElement): void {
  const grip = root.querySelector<HTMLElement>(".grip")!;
  let start: { y: number; height: number; max: number } | undefined;

  /** The log can grow by what the board can give up. */
  const highest = () => log.offsetHeight + Math.max(0, document.getElementById("work")!.getBoundingClientRect().height - BOARD_HEIGHT);
  function size(height: number, max = highest()): void {
    log.style.height = `${Math.round(Math.max(MIN_HEIGHT, Math.min(height, max)))}px`;
    log.scrollTop = log.scrollHeight;
  }
  function keep(): void {
    try { localStorage.setItem(STORED, String(parseInt(log.style.height))); } catch { /* storage may be blocked */ }
  }

  try {
    const kept = Number(localStorage.getItem(STORED));
    // the window may be smaller than last time
    if (kept >= MIN_HEIGHT) log.style.height = `min(${kept}px, 60vh)`;
  } catch { /* storage may be blocked */ }

  grip.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    start = { y: e.clientY, height: log.offsetHeight, max: highest() };
  });
  grip.addEventListener("pointermove", (e) => {
    if (start) size(start.height + start.y - e.clientY, start.max);
  });
  grip.addEventListener("lostpointercapture", () => {
    if (start && log.offsetHeight !== start.height) keep();
    start = undefined;
  });
  grip.addEventListener("dblclick", () => { size(HEIGHT); keep(); });
  grip.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    size(log.offsetHeight + (e.key === "ArrowUp" ? 18 : -18));
    keep();
  });
}

export function consoleView(root: HTMLElement, host: Host) {
  const log = root.querySelector<HTMLElement>(".log")!;
  const input = root.querySelector<HTMLInputElement>("input")!;
  const ghost = root.querySelector<HTMLElement>(".ghost")!;
  const history: string[] = [];
  let at = 0;
  resizable(root, log);

  function print(text: string, className = ""): void {
    const line = document.createElement("div");
    line.className = className;
    line.textContent = text;
    log.append(line);
    while (log.childElementCount > KEPT_LINES) log.firstElementChild!.remove();
    log.scrollTop = log.scrollHeight;
  }

  const atEnd = () => input.selectionStart === input.value.length;
  const offered = () => suggestion(input.value, host.board());

  /** The typed part is invisible there, it only pushes the suggestion behind the cursor. */
  function suggest(): void {
    const typed = document.createElement("span");
    typed.textContent = input.value;
    ghost.replaceChildren(typed, atEnd() ? offered() : "");
    ghost.scrollLeft = input.scrollLeft;
  }

  function show(value: string): void {
    input.value = value;
    input.setSelectionRange(value.length, value.length);
    suggest();
  }

  function tab(): void {
    const { head, candidates, more } = complete(input.value, host.board());
    if (candidates.length === 1) show(head + candidates[0] + (more ? " " : ""));
    else if (candidates.length > 1) {
      show(head + commonPrefix(candidates));
      print(candidates.join("  "), "hints");
    }
  }

  async function enter(): Promise<void> {
    const line = input.value.trim();
    show("");
    if (!line) return;
    history.push(line);
    at = history.length;
    print(`> ${line}`, "typed");
    const reply = await execute(line, host);
    if (reply.clear) log.replaceChildren();
    for (const text of reply.lines) print(text, reply.ok ? "" : "error");
  }

  input.addEventListener("input", suggest);
  input.addEventListener("keyup", suggest);
  input.addEventListener("click", suggest);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Tab" && !e.shiftKey && input.value && complete(input.value, host.board()).candidates.length) {
      e.preventDefault();
      tab();
    } else if (e.key === "ArrowRight" && atEnd() && offered()) {
      e.preventDefault();
      show(input.value + offered());
    } else if (e.key === "Enter") {
      e.preventDefault();
      void enter();
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      at = Math.max(0, Math.min(history.length, at + (e.key === "ArrowUp" ? -1 : 1)));
      show(history[at] ?? "");
    }
  });
  print('Type "help" for the commands.', "hints");

  return { focus: () => input.focus() };
}
