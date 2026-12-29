/** Downloads the model behind "Handwriting to text" (90 MB) and checks every file. Safe to run again. */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const NAME = 'trocr-small-handwritten';
const SOURCE = `https://huggingface.co/Xenova/${NAME}/resolve/02bea33ca09a70e2e2d91140a7e6e1a729606a5b`;
const FILES = {
  'config.json': 'ab388d889bdead2a554fc77ae4899caabdb279318e660b457afd29394e8ee43d',
  'generation_config.json': 'cce308da91e0d656e07404c70d4b9c9f5839d426f679eff6fda6dcc0e727e3b6',
  'preprocessor_config.json': '70da3434c33eedb3b56caf4067851741dfeed02f67576dcc3c6407c2533bfaf0',
  'tokenizer.json': '68bcb5468c854362a615f3d2ff6a5e4091a85f4c8198993ed9a30afe0b143737',
  'tokenizer_config.json': 'ce50304582ca15b925982e96dfe56548ddbaba89b584e73176d6bb3a5a0b4713',
  'special_tokens_map.json': 'd5469a60db23249c7f8945013d78df30b44b6bf686c6bb4740f4223f77b1b535',
  'onnx/encoder_model_fp16.onnx': 'a6dfefa49aa9ec400f08a526e8c43b7ceb028bd6de14ac40f79250af8319cfda',
  'onnx/decoder_model_merged_quantized.onnx': '51076aa396ab5939c4668db9de901ad51765094b4c05c4c8c1f8ae2012ba1e08',
};
const folder = join(import.meta.dirname, '../public/models', NAME);
const matches = (data, hash) => createHash('sha256').update(data).digest('hex') === hash;

for (const [file, hash] of Object.entries(FILES)) {
  const path = join(folder, file);
  const present = await readFile(path).catch(() => null);
  if (present && matches(present, hash)) continue;
  console.log(`Downloading ${file}`);
  const response = await fetch(`${SOURCE}/${file}`);
  if (!response.ok) throw new Error(`${file}: the server answered ${response.status}.`);
  const data = Buffer.from(await response.arrayBuffer());
  if (!matches(data, hash)) throw new Error(`${file}: the download is damaged. Run this again.`);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, data);
}
console.log('The handwriting model is installed.');
