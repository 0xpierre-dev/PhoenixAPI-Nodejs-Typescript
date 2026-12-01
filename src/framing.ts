import { PhoenixProtocolError } from "./errors.ts";

/** Every message exchanged with the bot ends with this byte (`'\x01'`). */
export const DELIMITER = 0x01;

/** Default upper bound for a single incoming message: 32 MiB. */
export const DEFAULT_MAX_FRAME_SIZE = 32 * 1024 * 1024;

/** Encodes a message as UTF-8 followed by the delimiter, in a single allocation. */
export function encodeFrame(message: string): Buffer {
  const length = Buffer.byteLength(message, "utf8");
  const frame = Buffer.allocUnsafe(length + 1);
  frame.write(message, 0, length, "utf8");
  frame[length] = DELIMITER;
  return frame;
}

/**
 * Splits a TCP byte stream into delimiter-terminated frames.
 *
 * Works on raw bytes rather than strings, so a multi-byte UTF-8 character split
 * across two TCP chunks is never corrupted (`0x01` can never appear inside a
 * multi-byte UTF-8 sequence). Frames contained in a single chunk are zero-copy
 * views of that chunk; only frames spanning several chunks are concatenated.
 */
export class FrameDecoder {
  readonly #maxFrameSize: number;
  #parts: Buffer[] = [];
  #bufferedBytes = 0;

  constructor(maxFrameSize: number = DEFAULT_MAX_FRAME_SIZE) {
    this.#maxFrameSize = maxFrameSize;
  }

  /** Bytes received that do not form a complete frame yet. */
  get bufferedBytes(): number {
    return this.#bufferedBytes;
  }

  /**
   * Feeds a chunk and calls `onFrame` for every complete frame (delimiter excluded).
   * @throws {PhoenixProtocolError} if a frame grows beyond `maxFrameSize`.
   */
  push(chunk: Buffer, onFrame: (frame: Buffer) => void): void {
    let start = 0;
    let end = chunk.indexOf(DELIMITER, start);

    while (end !== -1) {
      const tail = chunk.subarray(start, end);

      if (this.#parts.length === 0) {
        onFrame(tail);
      } else {
        this.#parts.push(tail);
        const frame = Buffer.concat(this.#parts, this.#bufferedBytes + tail.length);
        this.reset();
        onFrame(frame);
      }

      start = end + 1;
      end = chunk.indexOf(DELIMITER, start);
    }

    if (start < chunk.length) {
      const rest = chunk.subarray(start);
      this.#bufferedBytes += rest.length;

      if (this.#bufferedBytes > this.#maxFrameSize) {
        this.reset();
        throw new PhoenixProtocolError(
          `Incoming message exceeds the maximum frame size of ${this.#maxFrameSize} bytes`,
        );
      }

      this.#parts.push(rest);
    }
  }

  /** Drops any partially received frame. */
  reset(): void {
    this.#parts = [];
    this.#bufferedBytes = 0;
  }
}
