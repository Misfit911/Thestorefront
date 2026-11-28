const MAX_EDGE = 1600;
const MAX_SOURCE_BYTES = 25_000_000;

function looksLikeImage(file: File) {
  if (file.type.startsWith("image/")) return true;
  if (!file.type && file.size > 0) return true;
  return /\.(jpe?g|png|webp|heic|heif|gif|bmp|avif)$/i.test(file.name);
}

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("This photo could not be read. Save it as a JPEG and try again."));
    image.src = url;
  });
}

async function drawToCanvas(file: File) {
  let width = 0;
  let height = 0;
  let draw: ((context: CanvasRenderingContext2D, canvasWidth: number, canvasHeight: number) => void) | null = null;
  let cleanup = () => {};

  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      width = bitmap.width;
      height = bitmap.height;
      draw = (context, canvasWidth, canvasHeight) => context.drawImage(bitmap, 0, 0, canvasWidth, canvasHeight);
      cleanup = () => bitmap.close();
    } catch {
      draw = null;
    }
  }

  if (!draw) {
    const url = URL.createObjectURL(file);
    try {
      const image = await loadImage(url);
      width = image.naturalWidth;
      height = image.naturalHeight;
      draw = (context, canvasWidth, canvasHeight) => context.drawImage(image, 0, 0, canvasWidth, canvasHeight);
      cleanup = () => URL.revokeObjectURL(url);
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
  }

  if (!draw || width < 1 || height < 1) {
    cleanup();
    throw new Error("This photo could not be read. Save it as a JPEG and try again.");
  }

  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) {
    cleanup();
    throw new Error("This browser could not compress the image");
  }
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  draw(context, canvas.width, canvas.height);
  cleanup();
  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => {
    const timer = window.setTimeout(() => resolve(null), 20000);
    canvas.toBlob(
      (result) => {
        window.clearTimeout(timer);
        resolve(result && result.size > 0 ? result : null);
      },
      type,
      quality,
    );
  });
}

export async function compressImage(file: File) {
  if (!looksLikeImage(file)) throw new Error("Choose an image file");
  if (file.size > MAX_SOURCE_BYTES) throw new Error("Choose an image under 25 MB");
  const canvas = await drawToCanvas(file);
  const webp = await canvasToBlob(canvas, "image/webp", 0.75);
  const blob = webp ?? (await canvasToBlob(canvas, "image/jpeg", 0.82));
  if (!blob) throw new Error("Could not compress the image");
  const bytes = await blob.arrayBuffer();
  if (bytes.byteLength < 32) throw new Error("Could not compress the image");
  const type = blob.type === "image/jpeg" ? "image/jpeg" : "image/webp";
  return new File([bytes], type === "image/jpeg" ? "image.jpg" : "image.webp", { type });
}
