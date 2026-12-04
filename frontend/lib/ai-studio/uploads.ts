export type StudioLimits = {
  maxColours: number;
  maxPhotosPerColour: number;
  maxPhotosPerProduct: number;
  maxImageBytes: number;
  maxConcurrentUploads: number;
};

const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

export function sniffImage(buffer: Buffer) {
  if (buffer.length > 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") {
    return { mimeType: "image/webp", ext: "webp" };
  }
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: "image/jpeg", ext: "jpg" };
  }
  if (buffer.length > 8 && buffer[0] === 0x89 && buffer.toString("ascii", 1, 4) === "PNG") {
    return { mimeType: "image/png", ext: "png" };
  }
  return null;
}

export function declaredMimeAllowed(mime: string) {
  return ALLOWED_MIME.has(normalizeMime(mime));
}

export function normalizeMime(mime: string) {
  const value = mime.trim().toLowerCase();
  if (value === "image/jpg") return "image/jpeg";
  return value;
}

export function isPrivateStudioKey(key: string) {
  return key.startsWith("ai-studio/");
}

export function colourStockMatrix(colours: { name: string; sizes: { label: string; quantity: string }[] }[]) {
  const labels: string[] = [];
  const seen = new Set<string>();
  for (const colour of colours) {
    for (const size of colour.sizes) {
      const label = size.label.trim();
      const key = label.toLowerCase();
      if (!label || size.quantity.trim() === "" || !Number.isFinite(Number(size.quantity)) || seen.has(key)) continue;
      seen.add(key);
      labels.push(label);
    }
  }
  const stock = colours.flatMap((colour) =>
    labels.map((sizeLabel) => {
      const match = colour.sizes.find(
        (size) =>
          size.label.trim().toLowerCase() === sizeLabel.toLowerCase() &&
          size.quantity.trim() !== "" &&
          Number.isFinite(Number(size.quantity)),
      );
      const quantity = match ? Number(match.quantity) : 0;
      return {
        colourName: colour.name.trim().toLowerCase(),
        sizeLabel,
        quantity: Number.isFinite(quantity) ? quantity : 0,
        hidden: !match,
      };
    }),
  );
  return { sizes: labels.map((label) => ({ label })), stock };
}

export function missingStockRows(
  colours: string[],
  sizes: string[],
  stock: { colourName: string; sizeLabel: string }[],
) {
  const keys = new Set(stock.map((row) => `${row.colourName.trim().toLowerCase()}|${row.sizeLabel.trim().toLowerCase()}`));
  return colours.some((colour) =>
    sizes.some((size) => !keys.has(`${colour.trim().toLowerCase()}|${size.trim().toLowerCase()}`)),
  );
}

export function validateUploadBatch(
  input: {
    colourCount: number;
    photosPerColour: number[];
    fileBytes: number[];
    baselineCount: number;
    concurrent: number;
  },
  limits: StudioLimits,
) {
  const errors: string[] = [];
  if (input.colourCount > limits.maxColours) errors.push(`A product can have at most ${limits.maxColours} colours.`);
  if (input.photosPerColour.some((count) => count > limits.maxPhotosPerColour)) {
    errors.push(`A colour can have at most ${limits.maxPhotosPerColour} photographs.`);
  }
  const photos = input.photosPerColour.reduce((sum, count) => sum + count, 0);
  if (photos > limits.maxPhotosPerProduct) errors.push(`A product can have at most ${limits.maxPhotosPerProduct} photographs.`);
  if (input.fileBytes.some((size) => size > limits.maxImageBytes)) errors.push("Each original photograph must be 3 MB or smaller.");
  if (input.concurrent > limits.maxConcurrentUploads) errors.push(`Upload at most ${limits.maxConcurrentUploads} photographs at once.`);
  if (input.baselineCount !== 1) errors.push("Select exactly one baseline photograph.");
  return errors;
}
