import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

function storageValue(name: string) {
  const value = process.env[name]?.trim().replace(/^["']|["']$/g, "");
  return value || undefined;
}

function client() {
  const endpoint = storageValue("NEON_STORAGE_ENDPOINT");
  const region = storageValue("NEON_STORAGE_REGION");
  const accessKeyId = storageValue("NEON_STORAGE_ACCESS_KEY_ID");
  const secretAccessKey = storageValue("NEON_STORAGE_SECRET_ACCESS_KEY");
  if (!endpoint || !region || !accessKeyId || !secretAccessKey || !storageValue("NEON_STORAGE_BUCKET")) {
    throw new Error("STORAGE_NOT_CONFIGURED");
  }
  return new S3Client({
    region,
    endpoint,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
}

export function storageConfigured() {
  return Boolean(
    storageValue("NEON_STORAGE_ENDPOINT") &&
      storageValue("NEON_STORAGE_REGION") &&
      storageValue("NEON_STORAGE_ACCESS_KEY_ID") &&
      storageValue("NEON_STORAGE_SECRET_ACCESS_KEY") &&
      storageValue("NEON_STORAGE_BUCKET"),
  );
}

function transientStorageError(error: unknown) {
  const failure = error as { code?: string; name?: string; $metadata?: { httpStatusCode?: number } };
  const status = failure.$metadata?.httpStatusCode ?? 0;
  if (status >= 500) return true;
  return /EPIPE|ECONNRESET|ETIMEDOUT|Timeout|NetworkingError|EAI_AGAIN/i.test(`${failure.code || ""} ${failure.name || ""}`);
}

export async function presignPut(key: string, contentType: string) {
  const command = new PutObjectCommand({
    Bucket: storageValue("NEON_STORAGE_BUCKET"),
    Key: key,
    ContentType: contentType,
  });
  return getSignedUrl(client(), command, { expiresIn: 60 });
}

export async function putObject(key: string, body: Buffer, contentType: string) {
  const command = () =>
    new PutObjectCommand({
      Bucket: storageValue("NEON_STORAGE_BUCKET"),
      Key: key,
      Body: body,
      ContentLength: body.byteLength,
      ContentType: contentType,
    });
  try {
    await client().send(command());
  } catch (error) {
    if (!transientStorageError(error)) throw error;
    await client().send(command());
  }
}

export async function deleteObject(key: string) {
  await client().send(
    new DeleteObjectCommand({
      Bucket: storageValue("NEON_STORAGE_BUCKET"),
      Key: key,
    }),
  );
}

export function catalogueThumbKey(key: string) {
  return key.replace(/\.webp$/i, "") + "-thumb.webp";
}

export async function putPublicObject(key: string, body: Buffer, contentType: string) {
  const bucket = storageValue("NEON_STORAGE_BUCKET2");
  if (!bucket) throw new Error("PUBLIC_BUCKET_MISSING");
  await client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentLength: body.byteLength,
      ContentType: contentType,
    }),
  );
}

export function publicObjectUrl(key: string) {
  const endpoint = storageValue("NEON_STORAGE_ENDPOINT")?.replace(/\/$/, "");
  const bucket = storageValue("NEON_STORAGE_BUCKET2");
  if (!endpoint || !bucket) return "";
  return `${endpoint}/${bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

export async function getObject(key: string) {
  const result = await client().send(
    new GetObjectCommand({
      Bucket: storageValue("NEON_STORAGE_BUCKET"),
      Key: key,
    }),
  );
  const bytes = await result.Body?.transformToByteArray();
  if (!bytes) return null;
  return { bytes, contentType: result.ContentType || "application/octet-stream" };
}
