/** Getting a picture from the camera or the gallery up to the server. */
import { SESSION_ENDED } from "../store";

const MAX_SIDE = 1600;

/** A picture file shrunk to at most 1600 px on its longest side, as a JPEG. */
export async function downscale(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/jpeg", 0.8));
}

/** Uploads a picture and returns the path it can be read from (/api/photo/<id>). */
export async function uploadPhoto(blob: Blob): Promise<string> {
  const res = await fetch("/api/photo", { method: "POST", headers: { "content-type": blob.type || "image/jpeg" }, body: blob });
  if (res.status === 401) window.dispatchEvent(new Event(SESSION_ENDED));
  if (!res.ok) throw new Error(String(res.status));
  return ((await res.json()) as { url: string }).url;
}
