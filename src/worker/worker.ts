import { createHost, type Request } from "../core/protocol.ts";

const handle = createHost();

onmessage = (event: MessageEvent<{ id: number; request: Request }>) => {
  postMessage({ id: event.data.id, response: handle(event.data.request) });
};
