import { nativeImage } from "electron";
import path from "path";
import { ImageInput } from "../engine/claude";

/** Claude works best with images no bigger than about 1568px on the long side. */
const MAX_IMAGE_EDGE = 1568;

/** Loads an image, shrinks it if it's huge, and returns it base64-encoded for the API. */
export function loadImageForClaude(file: string): ImageInput {
  let img = nativeImage.createFromPath(file);
  if (img.isEmpty()) throw new Error(`Couldn't open ${path.basename(file)} as an image`);
  const { width, height } = img.getSize();
  const longEdge = Math.max(width, height);
  if (longEdge > MAX_IMAGE_EDGE) {
    const scale = MAX_IMAGE_EDGE / longEdge;
    img = img.resize({ width: Math.round(width * scale), height: Math.round(height * scale), quality: "best" });
  }
  return { data: img.toPNG().toString("base64"), mediaType: "image/png" };
}

/** Small preview of an image file for the chat panel, as a data: URL (null if it can't be read). */
export function imagePreviewDataUrl(file: string): string | null {
  const img = nativeImage.createFromPath(file);
  if (img.isEmpty()) return null;
  const { width } = img.getSize();
  return (width > 900 ? img.resize({ width: 900, quality: "good" }) : img).toDataURL();
}

/** Converts any image bytes to PNG. */
export function toPng(bytes: Uint8Array): Uint8Array {
  return nativeImage.createFromBuffer(Buffer.from(bytes)).toPNG();
}
