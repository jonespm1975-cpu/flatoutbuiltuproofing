import { stripImageMetadata } from "./image_metadata.ts";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function join(parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function pngChunk(type: string, payload: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + payload.length);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, payload.length, false);
  chunk.set(encoder.encode(type), 4);
  chunk.set(payload, 8);
  // CRC bytes are placeholders: this parser preserves chunks without altering
  // their contents and these fixtures exercise chunk-boundary handling.
  return chunk;
}

function webpChunk(type: string, payload: Uint8Array): Uint8Array {
  const padded = payload.length + (payload.length & 1);
  const chunk = new Uint8Array(8 + padded);
  chunk.set(encoder.encode(type), 0);
  new DataView(chunk.buffer).setUint32(4, payload.length, true);
  chunk.set(payload, 8);
  return chunk;
}

function webp(chunks: Uint8Array[]): Uint8Array {
  const body = join([encoder.encode("WEBP"), ...chunks]);
  const header = new Uint8Array(8);
  header.set(encoder.encode("RIFF"), 0);
  new DataView(header.buffer).setUint32(4, body.length, true);
  return join([header, body]);
}

Deno.test("JPEG removes EXIF, IPTC and comment segments but preserves image scan", () => {
  const app0 = new Uint8Array([0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46]);
  const exif = new Uint8Array([0xff, 0xe1, 0x00, 0x0a, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x47, 0x50]);
  const iptc = new Uint8Array([0xff, 0xed, 0x00, 0x06, 0x4c, 0x4f, 0x43, 0x41]);
  const comment = new Uint8Array([0xff, 0xfe, 0x00, 0x05, 0x54, 0x45, 0x53]);
  const scan = new Uint8Array([0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0xff, 0xd9]);
  const input = join([new Uint8Array([0xff, 0xd8]), app0, exif, iptc, comment, scan]);
  const output = stripImageMetadata(input, "image/jpeg");
  if (output.includes(0xe1) || output.includes(0xed) || output.includes(0xfe)) {
    throw new Error("JPEG metadata marker remained after sanitisation.");
  }
  if (!output.includes(0xe0) || !output.includes(0xda) || !output.includes(0xd9)) {
    throw new Error("JPEG image markers were not preserved.");
  }
});

Deno.test("PNG removes EXIF and text/time metadata while preserving image data", () => {
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const input = join([
    signature,
    pngChunk("eXIf", encoder.encode("GPSLatitude=51.5")),
    pngChunk("tEXt", encoder.encode("Location\u0000Waterlooville")),
    pngChunk("tIME", encoder.encode("time")),
    pngChunk("IDAT", new Uint8Array([1, 2, 3])),
    pngChunk("IEND", new Uint8Array()),
  ]);
  const output = stripImageMetadata(input, "image/png");
  const text = decoder.decode(output);
  if (text.includes("eXIf") || text.includes("tEXt") || text.includes("tIME") || text.includes("GPSLatitude")) {
    throw new Error("PNG metadata remained after sanitisation.");
  }
  if (!text.includes("IDAT") || !text.includes("IEND")) {
    throw new Error("PNG image data was not preserved.");
  }
});

Deno.test("extended WebP removes EXIF and XMP chunks and clears feature flags", () => {
  const vp8x = new Uint8Array(10);
  vp8x[0] = 0x0c; // EXIF and XMP flags
  const input = webp([
    webpChunk("VP8X", vp8x),
    webpChunk("EXIF", encoder.encode("GPSLatitude=51.5")),
    webpChunk("XMP ", encoder.encode("<location>private</location>")),
    webpChunk("VP8 ", new Uint8Array([1, 2, 3, 4])),
  ]);
  const output = stripImageMetadata(input, "image/webp");
  const text = decoder.decode(output);
  if (text.includes("EXIF") || text.includes("XMP ") || text.includes("GPSLatitude")) {
    throw new Error("WebP metadata remained after sanitisation.");
  }
  const outputView = new DataView(output.buffer, output.byteOffset, output.byteLength);
  if (outputView.getUint32(4, true) !== output.length - 8 || output[20] !== 0) {
    throw new Error("WebP size or metadata flags were not updated.");
  }
  if (!text.includes("VP8 ")) throw new Error("WebP image data was not preserved.");
});

Deno.test("simple WebP images without metadata remain supported", () => {
  const input = webp([webpChunk("VP8 ", new Uint8Array([1, 2, 3, 4]))]);
  const output = stripImageMetadata(input, "image/webp");
  if (decoder.decode(output).indexOf("VP8 ") < 0) {
    throw new Error("Simple WebP image data was not preserved.");
  }
});

Deno.test("malformed or mismatched image data is rejected", () => {
  let rejected = 0;
  try { stripImageMetadata(new Uint8Array([1, 2, 3]), "image/jpeg"); } catch { rejected++; }
  try { stripImageMetadata(new Uint8Array([1, 2, 3]), "image/png"); } catch { rejected++; }
  try { stripImageMetadata(new Uint8Array([1, 2, 3]), "image/webp"); } catch { rejected++; }
  if (rejected !== 3) throw new Error("Malformed image data was not rejected.");
});
