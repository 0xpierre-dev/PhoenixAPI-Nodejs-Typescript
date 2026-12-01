import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PhoenixProtocolError } from "../src/errors.ts";
import { encodeFrame, FrameDecoder } from "../src/framing.ts";

function decodeAll(decoder: FrameDecoder, chunks: Buffer[]): string[] {
  const frames: string[] = [];
  for (const chunk of chunks) {
    decoder.push(chunk, (frame) => frames.push(frame.toString("utf8")));
  }
  return frames;
}

describe("encodeFrame", () => {
  it("encodes UTF-8 and appends the 0x01 delimiter", () => {
    const frame = encodeFrame('{"name":"Élise"}');
    assert.deepEqual(frame, Buffer.concat([Buffer.from('{"name":"Élise"}'), Buffer.of(0x01)]));
  });
});

describe("FrameDecoder", () => {
  it("splits several frames contained in one chunk", () => {
    const frames = decodeAll(new FrameDecoder(), [Buffer.from("a\x01bb\x01ccc\x01")]);
    assert.deepEqual(frames, ["a", "bb", "ccc"]);
  });

  it("reassembles a frame spread over several chunks", () => {
    const frames = decodeAll(new FrameDecoder(), [
      Buffer.from('{"sta'),
      Buffer.from('tus":'),
      Buffer.from('"ok"}\x01{"x"'),
      Buffer.from(":1}\x01"),
    ]);
    assert.deepEqual(frames, ['{"status":"ok"}', '{"x":1}']);
  });

  it("never corrupts multi-byte characters split between chunks", () => {
    const bytes = encodeFrame("Pétale 🌸 ルナ");
    const chunks = Array.from(bytes, (byte) => Buffer.of(byte)); // one byte per chunk
    assert.deepEqual(decodeAll(new FrameDecoder(), chunks), ["Pétale 🌸 ルナ"]);
  });

  it("keeps an incomplete frame buffered until its delimiter arrives", () => {
    const decoder = new FrameDecoder();
    assert.deepEqual(decodeAll(decoder, [Buffer.from("abc")]), []);
    assert.equal(decoder.bufferedBytes, 3);
    assert.deepEqual(decodeAll(decoder, [Buffer.from("\x01")]), ["abc"]);
    assert.equal(decoder.bufferedBytes, 0);
  });

  it("rejects frames larger than maxFrameSize", () => {
    const decoder = new FrameDecoder(8);
    assert.throws(() => {
      decodeAll(decoder, [Buffer.from("0123456789")]);
    }, PhoenixProtocolError);
    assert.equal(decoder.bufferedBytes, 0);
  });
});
