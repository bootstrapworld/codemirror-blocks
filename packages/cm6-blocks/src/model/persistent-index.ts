/**
 * A persistent map from a non-negative integer (a node id) to a number (the id of the root that holds the node): a trie of 16-way
 * arrays on the key's base-16 digits, copied along the path of a change, so that a map made from another shares all it did not change
 * with it (the old map stays as it was). `batch` changes many keys of one map with the arrays that it made itself changed in place
 * (a transient), which makes the first map of a document, and the roots that an edit rebuilds, cheap.
 */

const BITS = 4;
const WIDTH = 1 << BITS;

interface Branch {
  /** the batch that made it (it may change it in place): a branch of a finished map is never written to */
  owner: object | null;
  /** the children (a branch) at an inner level; the values at level 0 */
  kids: (Branch | number | undefined)[];
}

const branch = (owner: object | null): Branch => ({
  owner,
  kids: new Array<Branch | number | undefined>(WIDTH),
});

/** the digit of `key` at `level` (level 0 is the lowest), by division: keys are not limited to 32 bits */
const digit = (key: number, level: number): number =>
  Math.floor(key / WIDTH ** level) % WIDTH;

export class IdMap {
  constructor(
    readonly top: Branch | null,
    /** the number of levels above the values: the keys up to WIDTH ** (height + 1) fit */
    readonly height: number,
    readonly size: number
  ) {}

  static readonly empty: IdMap = new IdMap(null, 0, 0);

  get(key: number): number | undefined {
    if (!this.top || key >= WIDTH ** (this.height + 1) || key < 0)
      return undefined;
    let b = this.top;
    for (let l = this.height; l > 0; l--) {
      const c = b.kids[digit(key, l)] as Branch | undefined;
      if (!c) return undefined;
      b = c;
    }
    return b.kids[digit(key, 0)] as number | undefined;
  }

  has(key: number): boolean {
    return this.get(key) !== undefined;
  }

  set(key: number, value: number): IdMap {
    return this.batch((b) => b.set(key, value));
  }

  delete(key: number): IdMap {
    return this.batch((b) => b.delete(key));
  }

  /** a map with all the changes that `f` makes through the batch (one new map; this one is not changed) */
  batch(f: (b: Batch) => void): IdMap {
    const b = new Batch(this.top, this.height, this.size);
    f(b);
    return b.finish(this);
  }

  /** every key and value (in key order) */
  forEach(f: (key: number, value: number) => void): void {
    const go = (b: Branch, l: number, prefix: number): void => {
      for (let i = 0; i < WIDTH; i++) {
        const c = b.kids[i];
        if (c === undefined) continue;
        const k = prefix + i * WIDTH ** l;
        if (l === 0) f(k, c as number);
        else go(c as Branch, l - 1, k);
      }
    };
    if (this.top) go(this.top, this.height, 0);
  }
}

/** the changes to one map, made in place on the branches that this batch made, and on copies of the others */
export class Batch {
  private readonly token = {};
  constructor(
    private top: Branch | null,
    private height: number,
    private size: number
  ) {}

  private own(b: Branch): Branch {
    if (b.owner === this.token) return b;
    const c = branch(this.token);
    for (let i = 0; i < WIDTH; i++) c.kids[i] = b.kids[i];
    return c;
  }

  set(key: number, value: number): void {
    if (!(key >= 0) || !Number.isInteger(key))
      throw new Error(`IdMap: not a node id: ${key}`);
    while (key >= WIDTH ** (this.height + 1)) {
      // (one more level on top: the old top is the first child of the new one)
      if (this.top) {
        const t = branch(this.token);
        t.kids[0] = this.top;
        this.top = t;
      }
      this.height++;
    }
    const top = (this.top = this.top ? this.own(this.top) : branch(this.token));
    let b = top;
    for (let l = this.height; l > 0; l--) {
      const i = digit(key, l);
      const c = b.kids[i] as Branch | undefined;
      const n = c ? this.own(c) : branch(this.token);
      b.kids[i] = n;
      b = n;
    }
    const i = digit(key, 0);
    if (b.kids[i] === undefined) this.size++;
    b.kids[i] = value;
  }

  delete(key: number): void {
    if (!this.top || !(key >= 0) || key >= WIDTH ** (this.height + 1)) return;
    if (this.get(key) === undefined) return;
    this.top = this.del(this.top, this.height, key);
    this.size--;
  }

  get(key: number): number | undefined {
    if (!this.top || !(key >= 0) || key >= WIDTH ** (this.height + 1))
      return undefined;
    let b = this.top;
    for (let l = this.height; l > 0; l--) {
      const c = b.kids[digit(key, l)] as Branch | undefined;
      if (!c) return undefined;
      b = c;
    }
    return b.kids[digit(key, 0)] as number | undefined;
  }

  /** `b` without `key` (null when nothing is left in it) */
  private del(b: Branch, l: number, key: number): Branch | null {
    const o = this.own(b);
    const i = digit(key, l);
    if (l === 0) o.kids[i] = undefined;
    else {
      const c = o.kids[i] as Branch | undefined;
      o.kids[i] = c ? (this.del(c, l - 1, key) ?? undefined) : undefined;
    }
    return o.kids.some((k) => k !== undefined) ? o : null;
  }

  finish(prev: IdMap): IdMap {
    // (the batch is over: its branches belong to the map, which never writes to them; the token is let go of)
    return this.top === prev.top
      ? prev
      : new IdMap(this.top, this.height, this.size);
  }
}
