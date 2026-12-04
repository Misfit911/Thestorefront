import { AutoProcessor, AutoModelForVision2Seq, RawImage, env } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.2.0";

env.allowLocalModels = false;
if (env.backends?.onnx?.wasm) env.backends.onnx.wasm.numThreads = 1;

const MODEL_ID = "HuggingFaceTB/SmolVLM-Instruct";

let loadedId = "";
let processor = null;
let model = null;
let cancelled = false;
let busy = false;
let pulse = 0;
let pulseMessage = "";

function say(message) {
  pulseMessage = message;
  self.postMessage({ type: "progress", message });
}

function startPulse() {
  if (pulse) return;
  pulse = setInterval(() => {
    if (!cancelled && pulseMessage) self.postMessage({ type: "progress", message: pulseMessage });
  }, 15_000);
}

function stopPulse() {
  if (!pulse) return;
  clearInterval(pulse);
  pulse = 0;
}

function report(progress) {
  if (progress.status === "progress" && progress.total) {
    const percent = Math.round((progress.loaded / progress.total) * 100);
    say(`Downloading the on-device model ${percent}%. The first time is about 1.2 GB.`);
    return;
  }
  if (progress.status === "initiate") {
    say("Downloading the on-device model. The first time is about 1.2 GB.");
    return;
  }
  if (progress.status === "ready" || progress.status === "done") {
    say("Preparing the on-device model");
  }
}

function resolveModel() {
  return MODEL_ID;
}

async function load(modelId) {
  if (model && loadedId === modelId) return;
  if (model?.dispose) await model.dispose();
  model = null;
  processor = null;
  loadedId = modelId;
  processor = await AutoProcessor.from_pretrained(modelId, { progress_callback: report });
  model = await AutoModelForVision2Seq.from_pretrained(modelId, {
    dtype: {
      embed_tokens: "fp16",
      vision_encoder: "q4",
      decoder_model_merged: "q4",
    },
    device: "webgpu",
    progress_callback: report,
  });
}

async function canvasImage(blob) {
  const bitmap = await createImageBitmap(blob);
  const longest = Math.max(bitmap.width, bitmap.height);
  const scale = longest > 384 ? 384 / longest : 1;
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The photograph could not be prepared");
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const resized = await canvas.convertToBlob({ type: "image/png" });
  const url = URL.createObjectURL(resized);
  try {
    return await RawImage.fromURL(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

self.onmessage = async (event) => {
  if (event.data?.type === "cancel") {
    cancelled = true;
    return;
  }
  if (event.data?.type !== "generate") return;
  if (busy) {
    self.postMessage({ type: "error", error: "unavailable" });
    return;
  }
  busy = true;
  cancelled = false;
  say("Downloading the on-device model. The first time is about 1.2 GB.");
  startPulse();
  try {
    const modelId = resolveModel();
    await load(modelId);
    if (cancelled) return;
    say("Reading the photograph");
    const image = await canvasImage(event.data.image);
    const messages = [{ role: "user", content: [{ type: "image" }, { type: "text", text: String(event.data.prompt ?? "") }] }];
    const text = processor.apply_chat_template(messages, { add_generation_prompt: true });
    const inputs = await processor(text, [image], { do_image_splitting: false });
    say("Writing the product copy");
    const generated = await model.generate({ ...inputs, max_new_tokens: 220, do_sample: false });
    if (cancelled) return;
    const decoded = processor.batch_decode(generated.slice(null, [inputs.input_ids.dims.at(-1), null]), { skip_special_tokens: true });
    self.postMessage({ type: "text", text: String(decoded[0] ?? "").trim() });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const noGpu = /webgpu|gpu|adapter|shader-f16|f16/i.test(message);
    self.postMessage({ type: "error", error: noGpu ? "no_webgpu" : "unavailable" });
  } finally {
    stopPulse();
    busy = false;
  }
};
