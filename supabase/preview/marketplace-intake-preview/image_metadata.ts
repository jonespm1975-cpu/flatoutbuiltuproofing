const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

function join(parts: Uint8Array[]): Uint8Array {
  const size = parts.reduce((total, part) => total + part.length, 0);
  const output = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

function ascii(bytes: Uint8Array, start: number, end: number): string {
  return String.fromCharCode(...bytes.subarray(start, end));
}

function stripJpegMetadata(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    throw new Error("Invalid JPEG image.");
  }

  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let offset = 2;
  let reachedScan = false;

  while (offset < bytes.length) {
    const markerStart = offset;
    if (bytes[offset] !== 0xff) throw new Error("Malformed JPEG marker sequence.");
    while (offset < bytes.length && bytes[offset] === 0xff) offset++;
    if (offset >= bytes.length) throw new Error("Truncated JPEG marker.");

    const marker = bytes[offset++];
    if (marker === 0x00) throw new Error("Unexpected stuffed JPEG byte outside scan data.");
    if (marker === 0xd9) {
      kept.push(bytes.subarray(markerStart, offset));
      if (offset !== bytes.length) kept.push(bytes.subarray(offset));
      return join(kept);
    }

    // Start of Scan: image entropy data follows. JPEG EXIF, XMP and IPTC
    // application metadata is stored in header segments before this marker.
    if (marker === 0xda) {
      if (offset + 2 > bytes.length) throw new Error("Truncated JPEG scan header.");
      const length = (bytes[offset] << 8) | bytes[offset + 1];
      if (length < 2 || offset + length > bytes.length) throw new Error("Invalid JPEG scan header.");
      kept.push(bytes.subarray(markerStart));
      reachedScan = true;
      break;
    }

    // Standalone markers carry no length.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      kept.push(bytes.subarray(markerStart, offset));
      continue;
    }

    if (offset + 2 > bytes.length) throw new Error("Truncated JPEG segment length.");
    const length = (bytes[offset] << 8) | bytes[offset + 1];
    if (length < 2 || offset + length > bytes.length) throw new Error("Invalid JPEG segment length.");
    const segmentEnd = offset + length;
    const payloadStart = offset + 2;
    const payload = bytes.subarray(payloadStart, segmentEnd);

    const isIccProfile = marker === 0xe2 &&
      payload.length >= 12 && ascii(payload, 0, 12) === "ICC_PROFILE\\0";
    const keepApplicationSegment =
      marker === 0xe0 || marker === 0xee || isIccProfile;
    const removeMetadata =
      marker === 0xe1 || marker === 0xed || marker === 0xfe ||
      (marker >= 0xe0 && marker <= 0xef && !keepApplicationSegment);

    if (!removeMetadata) kept.push(bytes.subarray(markerStart, segmentEnd));
    offset = segmentEnd;
  }

  if (!reachedScan) throw new Error("JPEG image has no image scan.");
  return join(kept);
}

function stripPngMetadata(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 20 || !PNG_SIGNATURE.every((value, index) => bytes[index] === value)) {
    throw new Error("Invalid PNG image.");
  }

  const kept: Uint8Array[] = [bytes.subarray(0, 8)];
  let offset = 8;
  let foundEnd = false;

  while (offset + 12 <= bytes.length) {
    const chunkStart = offset;
    const length = new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0, false);
    const chunkEnd = offset + 12 + length;
    if (chunkEnd > bytes.length) throw new Error("Truncated PNG chunk.");
    const type = ascii(bytes, offset + 4, offset + 8);
    const remove = ["eXIf", "tEXt", "iTXt", "zTXt", "tIME"].includes(type);
    if (!remove) kept.push(bytes.subarray(chunkStart, chunkEnd));
    offset = chunkEnd;
    if (type === "IEND") {
      foundEnd = true;
      break;
    }
  }

  if (!foundEnd || offset !== bytes.length) throw new Error("PNG image has an invalid end chunk.");
  return join(kept);
}

function stripWebpMetadata(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 20 || ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 12) !== "WEBP") {
    throw new Error("Invalid WebP image.");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const declaredEnd = view.getUint32(4, true) + 8;
  if (declaredEnd !== bytes.length) throw new Error("Invalid WebP RIFF size.");

  const kept: Uint8Array[] = [bytes.subarray(0, 12)];
  let offset = 12;
  let foundVp8x = false;
  let foundMetadataChunk = false;

  while (offset + 8 <= bytes.length) {
    const start = offset;
    const type = ascii(bytes, offset, offset + 4);
    const length = view.getUint32(offset + 4, true);
    const paddedLength = length + (length & 1);
    const end = offset + 8 + paddedLength;
    if (end > bytes.length) throw new Error("Truncated WebP chunk.");

    if (type === "VP8X") {
      if (length < 10) throw new Error("Invalid WebP extended header.");
      const chunk = bytes.slice(start, end);
      // VP8X flags byte: bit 3 signals EXIF and bit 2 signals XMP.
      chunk[8] &= ~0x0c;
      kept.push(chunk);
      foundVp8x = true;
    } else if (type === "EXIF" || type === "XMP ") {
      foundMetadataChunk = true;
    } else {
      kept.push(bytes.subarray(start, end));
    }
    offset = end;
  }

  if (offset !== bytes.length || (foundMetadataChunk && !foundVp8x)) {
    throw new Error("WebP image has invalid or unsupported chunk layout.");
  }

  const output = join(kept);
  new DataView(output.buffer, output.byteOffset, output.byteLength)
    .setUint32(4, output.length - 8, true);
  return output;
}

/**
 * Remove standard location-bearing and descriptive metadata from accepted
 * JPEG, PNG and WebP uploads before they are stored or made available to users.
 * Colour profiles and image pixel data are retained.
 */
export function stripImageMetadata(
  bytes: Uint8Array,
  mime: "image/jpeg" | "image/png" | "image/webp",
): Uint8Array {
  if (mime === "image/jpeg") return stripJpegMetadata(bytes);
  if (mime === "image/png") return stripPngMetadata(bytes);
  return stripWebpMetadata(bytes);
}
