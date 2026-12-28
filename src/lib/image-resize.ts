/** Browser-only: crops an uploaded picture to a small square data URL for personal settings. */
export async function squareImage(file: File, size = 160): Promise<string> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024)
    throw new Error("Choose a PNG, JPEG or WebP image up to 5 MB.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This image could not be opened.");
  }
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Image preview unavailable.");
  const scale = Math.max(size / bitmap.width, size / bitmap.height);
  ctx.drawImage(
    bitmap,
    (size - bitmap.width * scale) / 2,
    (size - bitmap.height * scale) / 2,
    bitmap.width * scale,
    bitmap.height * scale,
  );
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}
