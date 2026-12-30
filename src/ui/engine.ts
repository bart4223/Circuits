import { createHost, type Request, type Response } from "../core/protocol.ts";

declare const WORKER_SOURCE: string;

export interface Engine {
  route: string;
  ask(request: Request): Promise<Response>;
}

function connect(url: string, route: string): Promise<Engine> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(url);
    const waiting = new Map<number, (response: Response) => void>();
    let next = 0;
    const engine: Engine = {
      route,
      ask: (request) => new Promise((done) => {
        waiting.set(++next, done);
        worker.postMessage({ id: next, request });
      }),
    };
    const fail = (reason: string) => {
      worker.terminate();
      reject(new Error(reason));
    };
    const timeout = setTimeout(() => fail("no answer"), 2000);
    worker.onerror = () => fail("worker error");
    worker.onmessage = (event: MessageEvent<{ id: number; response: Response }>) => {
      waiting.get(event.data.id)?.(event.data.response);
      waiting.delete(event.data.id);
    };
    engine.ask({ type: "ping" }).then(() => {
      clearTimeout(timeout);
      resolve(engine);
    });
  });
}

/** Starts the worker from a blob URL, then tries a data URL, and only then computes in the page itself. */
export async function startEngine(): Promise<Engine> {
  const routes: [string, () => string][] = [
    ["Web Worker (blob URL)", () => URL.createObjectURL(new Blob([WORKER_SOURCE], { type: "text/javascript" }))],
    ["Web Worker (data URL)", () => "data:text/javascript;charset=utf-8," + encodeURIComponent(WORKER_SOURCE)],
  ];
  for (const [route, url] of routes) {
    try {
      return await connect(url(), route);
    } catch {
      // some views forbid workers, that is expected there
    }
  }
  console.info("No Web Worker here, the simulation runs in the page itself");
  const handle = createHost();
  return { route: "the page itself, no worker", ask: async (request) => handle(request) };
}
