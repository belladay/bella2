import zlib from "zlib";

/**
 * A tiny zip reader, enough to pull the XML out of Word, PowerPoint, Excel,
 * OpenDocument and EPUB files (all of which are zip files inside). Supports the
 * two compression methods those use (stored and deflate). No zip64 or encryption.
 */

/** Stops a malicious file from inflating into gigabytes. */
const MAX_ENTRY_BYTES = 50 * 1024 * 1024;

/** Returns the contents of the entries whose names `want` accepts. */
export function readZip(buf: Buffer, want: (name: string) => boolean): Map<string, Buffer> {
  // The "end of central directory" record sits in the last 22 to ~64k bytes.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("This file looks damaged (it isn't a valid zip).");

  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = new Map<string, Buffer>();
  for (let n = 0; n < count; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const compressedSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;
    if (!want(name) || localOffset + 30 > buf.length) continue;

    const start = localOffset + 30 + buf.readUInt16LE(localOffset + 26) + buf.readUInt16LE(localOffset + 28);
    const data = buf.subarray(start, start + compressedSize);
    if (method === 0) out.set(name, data);
    else if (method === 8) out.set(name, zlib.inflateRawSync(data, { maxOutputLength: MAX_ENTRY_BYTES }));
  }
  return out;
}
