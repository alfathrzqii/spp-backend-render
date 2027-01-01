import type { IncomingMessage, ServerResponse } from "http";

export function captureRawBody(
  req: IncomingMessage & { rawBody?: string },
  _res: ServerResponse,
  buf: Buffer
): void {
  if (buf && buf.length > 0) {
    req.rawBody = buf.toString("utf8");
  }
}
