import 'fake-indexeddb/auto';
import { Blob as NodeBlob } from 'node:buffer';

/** jsdom has no canvas: provide deterministic text metrics (0.5 em per character). */
class FakeContext {
  font = '10px sans';
  measureText(text: string) {
    const size = Number(/(\d+(?:\.\d+)?)px/.exec(this.font)?.[1] ?? 10);
    return { width: text.length * size * 0.5, fontBoundingBoxAscent: size * 0.9, fontBoundingBoxDescent: size * 0.25 };
  }
}
Object.assign(globalThis, {
  OffscreenCanvas: class { getContext() { return new FakeContext(); } },
});

/** jsdom's reader rejects the Node blobs that fake-indexeddb returns. */
/** Node's Blob survives structuredClone; jsdom's does not. */
globalThis.Blob = NodeBlob as never;

globalThis.FileReader = class {
  result = '';
  onload = () => {};
  readAsDataURL(blob: Blob) {
    void blob.arrayBuffer().then((data) => {
      this.result = `data:${blob.type};base64,${Buffer.from(data).toString('base64')}`;
      this.onload();
    });
  }
} as never;
