/**
 * Client-side only: readies a photo or PDF for upload to private storage.
 * Shared by the receipt scanner and the note scanner.
 */

const MAX_IMAGE_EDGE = 2000;

export type Prepared = { blob: Blob; mimeType: string; extension: string };

/**
 * Shrinks photos before upload: a modern phone camera produces several
 * megabytes at a resolution far beyond what is needed to read a till slip or a page of notes, and
 * a smaller file uploads faster on mobile data. PDFs pass through untouched.
 */
export async function prepareForUpload(file: File): Promise<Prepared> {
  if (file.type === "application/pdf") {
    return { blob: file, mimeType: "application/pdf", extension: "pdf" };
  }

  if (!file.type.startsWith("image/")) {
    throw new Error("Use a JPEG, PNG, WebP or PDF.");
  }

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(bitmap.width, bitmap.height));

    if (scale === 1 && file.size <= 2 * 1024 * 1024 && isDirectlySupported(file.type)) {
      bitmap.close();
      return {
        blob: file,
        mimeType: file.type,
        extension: extensionFor(file.type),
      };
    }

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));

    const context = canvas.getContext("2d");
    if (!context) throw new Error("no 2d context");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85),
    );
    if (!blob) throw new Error("could not encode");

    return { blob, mimeType: "image/jpeg", extension: "jpg" };
  } catch {
    if (isDirectlySupported(file.type)) {
      return { blob: file, mimeType: file.type, extension: extensionFor(file.type) };
    }
    throw new Error(
      "That image format could not be read. Take a photo with the camera, or convert it to JPEG first.",
    );
  }
}

function isDirectlySupported(mimeType: string) {
  return ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(mimeType);
}

function extensionFor(mimeType: string) {
  return { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" }[
    mimeType
  ] ?? "jpg";
}
