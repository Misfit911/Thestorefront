import sharp from "sharp";

const CATALOGUE_EDGE = 1600;
const THUMB_EDGE = 400;
const MODEL_EDGE = 768;

export class ImageProcessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImageProcessError";
  }
}

export async function processStudioImage(input: Buffer) {
  try {
    const catalogue = await sharp(input, { failOn: "error" })
      .rotate()
      .resize({ width: CATALOGUE_EDGE, height: CATALOGUE_EDGE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    const thumb = await sharp(catalogue)
      .resize({ width: THUMB_EDGE, height: THUMB_EDGE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 76 })
      .toBuffer();
    const model = await sharp(catalogue)
      .resize({ width: MODEL_EDGE, height: MODEL_EDGE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 76 })
      .toBuffer();
    return { catalogue, thumb, model, mimeType: "image/webp" };
  } catch {
    throw new ImageProcessError("That file is not a readable JPEG, PNG, or WebP image.");
  }
}
