import { handle, type Request } from "../core/protocol.ts";

onmessage = (event: MessageEvent<{ id: number; request: Request }>) => {
  postMessage({ id: event.data.id, response: handle(event.data.request) });
};
