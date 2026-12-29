export interface AssetSource {
  load(id: string): Promise<Blob | null>;
}

interface Entry {
  readonly url: string | null;
  readonly image: HTMLImageElement | null;
}

/** Loads pictures the first time they are drawn and keeps them for the session. */
export class AssetCache {
  private readonly entries = new Map<string, Entry>();
  private readonly pending = new Map<string, Promise<void>>();

  constructor(private readonly source: AssetSource, private readonly onLoad: () => void) {}

  /** The picture, `null` when it is missing or broken, `undefined` while it loads. */
  get(id: string): HTMLImageElement | null | undefined {
    const entry = this.entries.get(id);
    if (!entry) void this.request(id);
    return entry?.image;
  }

  /** Resolves when all pictures are ready to draw, or known to be missing. */
  async ensure(ids: Iterable<string>): Promise<void> {
    await Promise.all(Array.from(new Set(ids), (id) => (this.entries.has(id) ? undefined : this.request(id))));
  }

  /** Tries failed pictures again, for example after coming back online. */
  retry(): void {
    let any = false;
    for (const [id, { image, url }] of this.entries) {
      if (image) continue;
      if (url) URL.revokeObjectURL(url);
      this.entries.delete(id);
      any = true;
    }
    if (any) this.onLoad();
  }

  dispose(): void {
    for (const { url } of this.entries.values()) if (url) URL.revokeObjectURL(url);
    this.entries.clear();
  }

  private request(id: string): Promise<void> {
    let task = this.pending.get(id);
    if (!task) {
      task = this.load(id).then((entry) => {
        this.entries.set(id, entry);
        this.pending.delete(id);
        this.onLoad();
      });
      this.pending.set(id, task);
    }
    return task;
  }

  private async load(id: string): Promise<Entry> {
    let url: string | null = null;
    try {
      const blob = await this.source.load(id);
      if (!blob) return { url, image: null };
      url = URL.createObjectURL(blob);
      const image = new Image();
      image.src = url;
      await image.decode();
      return { url, image };
    } catch (error) {
      console.error('InkFlow could not load an image', error);
      return { url, image: null };
    }
  }
}
