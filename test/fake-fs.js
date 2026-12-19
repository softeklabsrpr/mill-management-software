// In-memory stand-in for a File System Access directory handle: just the methods store.js uses.
// Writes are swapped in on close(), as in the browser. `fail` lets a test make one file's writes fail.
const notFound = (n) => Object.assign(new Error(n + ' not found'), { name: 'NotFoundError' });

export class FakeFile {
  constructor(name, dir) { this.kind = 'file'; this.name = name; this.dir = dir; this.bytes = new Uint8Array(); }
  async getFile() { const b = this.bytes; return { size: b.length, arrayBuffer: async () => b.slice().buffer }; }
  async createWritable() {
    if (this.dir.fail && this.dir.fail(this.name)) throw Object.assign(new Error('locked (simulated)'), { name: 'NoModificationAllowedError' });
    let next = new Uint8Array();
    return {
      write: async (data) => { next = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data); },
      close: async () => { this.bytes = next; },
      abort: async () => {},
    };
  }
}

export class FakeDir {
  constructor(name = 'data') { this.kind = 'directory'; this.name = name; this.entries = new Map(); this.fail = null; }
  async getFileHandle(name, { create } = {}) {
    let e = this.entries.get(name);
    if (!e) { if (!create) throw notFound(name); e = new FakeFile(name, this); this.entries.set(name, e); }
    return e;
  }
  async getDirectoryHandle(name, { create } = {}) {
    let e = this.entries.get(name);
    if (!e) { if (!create) throw notFound(name); e = new FakeDir(name); e.fail = this.fail; this.entries.set(name, e); }
    return e;
  }
  async removeEntry(name) { if (!this.entries.delete(name)) throw notFound(name); }
  async *values() { yield* this.entries.values(); }
  async isSameEntry(o) { return o === this; }
  // Test helpers.
  text(name) { return new TextDecoder('utf-8', { ignoreBOM: true }).decode(this.entries.get(name).bytes); }
  put(name, text) { const f = new FakeFile(name, this); f.bytes = new TextEncoder().encode(text); this.entries.set(name, f); }
  names() { return [...this.entries.keys()].sort(); }
}
