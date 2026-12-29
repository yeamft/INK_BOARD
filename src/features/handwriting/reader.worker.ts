import { AutoModelForVision2Seq, AutoProcessor, AutoTokenizer, env, RawImage, type Tensor } from '@huggingface/transformers';
import runtimeUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.mjs?url';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import { MODEL, type LineImage, type LineText } from './reader';

// Everything comes from this app's own address; nothing is fetched from or sent to anyone else.
env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = '/models/';
env.useBrowserCache = false;
env.useWasmCache = false;
env.backends.onnx.wasm!.wasmPaths = { mjs: new URL(runtimeUrl, self.location.href).href, wasm: new URL(wasmUrl, self.location.href).href };

/** The part that looks at the picture does most of the work and suits a graphics chip. An 8-bit version of it misreads more words. */
const loadModel = (encoder: 'webgpu' | 'wasm') => AutoModelForVision2Seq.from_pretrained(MODEL, {
  dtype: { encoder_model: 'fp16', decoder_model_merged: 'q8' }, device: { encoder_model: encoder, decoder_model_merged: 'wasm' },
});

interface Adapter { readonly features: ReadonlySet<string>; readonly info?: { readonly isFallbackAdapter?: boolean } }

async function hasGraphicsChip(): Promise<boolean> {
  const { gpu } = navigator as { gpu?: { requestAdapter(): Promise<Adapter | null> } };
  const adapter = await gpu?.requestAdapter().catch(() => null);
  return Boolean(adapter?.features.has('shader-f16') && !adapter.info?.isFallbackAdapter);
}

const load = async () => Promise.all([
  AutoTokenizer.from_pretrained(MODEL), AutoProcessor.from_pretrained(MODEL),
  await hasGraphicsChip() ? loadModel('webgpu').catch(() => loadModel('wasm')) : loadModel('wasm'),
]);
let loading: ReturnType<typeof load> | null = null;

async function read({ data, width, height }: LineImage): Promise<LineText> {
  const [tokenizer, processor, model] = await (loading ??= load());
  const { pixel_values } = await processor(new RawImage(data, width, height, 4).rgb());
  const ids = await model.generate({ pixel_values, max_new_tokens: 64 }) as Tensor;
  const { logits } = await model({ pixel_values, decoder_input_ids: ids }) as { logits: Tensor };
  return { text: tokenizer.batch_decode(ids, { skip_special_tokens: true })[0], confidence: confidence(logits, (ids.tolist()[0] as bigint[]).map(Number)) };
}

/** Geometric mean of the probability the model gave each piece it wrote. */
function confidence(logits: Tensor, ids: readonly number[]): number {
  const size = logits.dims[2];
  let sum = 0;
  for (let i = 0; i + 1 < ids.length; i++) {
    const row = (logits.data as Float32Array).subarray(i * size, (i + 1) * size);
    let top = -Infinity;
    for (const v of row) top = Math.max(top, v);
    let total = 0;
    for (const v of row) total += Math.exp(v - top);
    sum += row[ids[i + 1]] - top - Math.log(total);
  }
  return Math.exp(sum / Math.max(1, ids.length - 1));
}

// The first message loads the model and, with a blank picture, prepares the graphics chip.
self.onmessage = ({ data: { id, line } }: MessageEvent<{ id: number; line: LineImage }>) => {
  read(line).then((result) => self.postMessage({ id, result }), (error: unknown) => {
    loading = null;
    self.postMessage({ id, error: String(error) });
  });
};
