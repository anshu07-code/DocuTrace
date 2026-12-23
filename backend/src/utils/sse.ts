import type { Response } from "express";

export type RawSseEvent = {
  event: string;
  data: unknown;
};

/**
 * HTTP response par ek SSE event likhta hai.
 *
 * SSE format:
 *   event: token
 *   data: {"text":"hello"}
 *   <blank line>
 */
export function writeSse(
  res: Response,
  event: string,
  data: unknown
): void {
  res.write(
    `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  );
}

function parseSseBlock(block: string): RawSseEvent | null {
  let event = "message";
  const dataLines: string[] = [];

  for (const rawLine of block.split("\n")) {
    const line = rawLine.replace(/\r$/, "");
    if (line.length === 0 || line.startsWith(":")) {
      continue;
    }

    if (line.startsWith("event:")) {
      event = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      const value = line.slice(5);
      dataLines.push(
        value.startsWith(" ") ? value.slice(1) : value
      );
    }
  }

  if (dataLines.length === 0) {
    return null;
  }

  const rawData = dataLines.join("\n");
  let data: unknown = rawData;

  try {
    data = JSON.parse(rawData);
  } catch {
    // JSON nahi hai to raw string hi aage bhej denge;
    // caller schema validation se reject kar dega.
  }

  return { event, data };
}

/**
 * Upstream `text/event-stream` body ko parse karta hai.
 *
 * Chunk boundary par event toot sakta hai (ek SSE event do network
 * chunks me aa sakta hai), isliye buffer me `\n\n` boundary dhoondhte hain.
 */
export async function* parseSseStream(
  body: ReadableStream<Uint8Array>
): AsyncGenerator<RawSseEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        finished = true;
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, "\n");

      let boundary = buffer.indexOf("\n\n");
      while (boundary !== -1) {
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);

        const parsed = parseSseBlock(block);
        if (parsed) {
          yield parsed;
        }

        boundary = buffer.indexOf("\n\n");
      }
    }

    buffer += decoder.decode();
    buffer = buffer.replace(/\r\n/g, "\n");

    if (buffer.trim().length > 0) {
      const parsed = parseSseBlock(buffer);
      if (parsed) {
        yield parsed;
      }
    }
  } finally {
    if (!finished) {
      try {
        await reader.cancel();
      } catch {
        // Reader already closed/cancelled ho sakta hai.
      }
    }

    try {
      reader.releaseLock();
    } catch {
      // Lock already released ho sakta hai.
    }
  }
}
