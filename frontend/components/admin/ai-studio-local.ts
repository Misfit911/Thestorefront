const WORKER_URL = "/ai-studio-local-worker.js?v=5";
const LOCAL_TIMEOUT_MS = 180_000;
const LOCAL_LIMIT_MS = 15 * 60 * 1000;

type LocalError = "no_webgpu" | "timeout" | "unavailable";
type WorkerMessage = { type?: string; message?: string; text?: string; error?: LocalError };

let worker: Worker | null = null;

function sharedWorker() {
  if (!worker) worker = new Worker(WORKER_URL, { type: "module" });
  return worker;
}

async function postLocal(jobId: string, body: { text: string } | { error: LocalError }) {
  const response = await fetch(`/api/admin/ai-studio/generations/${jobId}/local`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new Error(json.error || "The on-device result could not be saved");
}

export async function runLocalModel(
  jobId: string,
  prompt: string,
  model: string,
  hooks: { onProgress: (message: string) => void; onDone: (kind: "text" | "error") => void },
) {
  const adapter = navigator.gpu ? await navigator.gpu.requestAdapter().catch(() => null) : null;
  if (!adapter) {
    hooks.onDone("error");
    await postLocal(jobId, { error: "no_webgpu" });
    return;
  }
  const imageResponse = await fetch(`/api/admin/ai-studio/generations/${jobId}/model-image`);
  if (!imageResponse.ok) {
    hooks.onDone("error");
    await postLocal(jobId, { error: "unavailable" });
    return;
  }
  const image = await imageResponse.blob();
  const current = sharedWorker();
  const startedAt = Date.now();
  let settled = false;
  let timer = 0;
  const finish = async (body: { text: string } | { error: LocalError }, kind: "text" | "error") => {
    if (settled) return;
    settled = true;
    window.clearTimeout(timer);
    current.removeEventListener("message", onMessage);
    hooks.onDone(kind);
    await postLocal(jobId, body);
  };
  const arm = () => {
    window.clearTimeout(timer);
    const remaining = LOCAL_LIMIT_MS - (Date.now() - startedAt);
    if (remaining <= 0) {
      current.postMessage({ type: "cancel" });
      void finish({ error: "timeout" }, "error");
      return;
    }
    timer = window.setTimeout(() => {
      current.postMessage({ type: "cancel" });
      void finish({ error: "timeout" }, "error");
    }, Math.min(LOCAL_TIMEOUT_MS, remaining));
  };
  const onMessage = (event: MessageEvent<WorkerMessage>) => {
    const data = event.data;
    if (!data) return;
    if (data.type === "progress" && data.message) {
      hooks.onProgress(data.message);
      arm();
      return;
    }
    if (data.type === "text" && data.text?.trim()) {
      void finish({ text: data.text }, "text");
      return;
    }
    if (data.type === "text" || data.type === "error") {
      const error = data.error === "no_webgpu" || data.error === "timeout" ? data.error : "unavailable";
      void finish({ error }, "error");
    }
  };
  current.addEventListener("message", onMessage);
  arm();
  hooks.onProgress("Running on this computer. The first time downloads about 1.2 GB.");
  current.postMessage({ type: "generate", model, prompt, image });
}
