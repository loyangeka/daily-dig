/**
 * In-memory Store for the local harness and tests. Mirrors the semantics
 * of the Devvit Redis adapter in src/server/index.ts.
 */
export class MemoryStore {
  constructor() {
    this.hashes = new Map();
    this.zsets = new Map();
  }
  #hash(key) {
    if (!this.hashes.has(key)) this.hashes.set(key, new Map());
    return this.hashes.get(key);
  }
  #zset(key) {
    if (!this.zsets.has(key)) this.zsets.set(key, new Map());
    return this.zsets.get(key);
  }
  async hGetAll(key) {
    return Object.fromEntries(this.#hash(key));
  }
  async hSet(key, fields) {
    const h = this.#hash(key);
    for (const [f, v] of Object.entries(fields)) h.set(f, String(v));
  }
  async hIncrBy(key, field, by) {
    const h = this.#hash(key);
    const next = Number(h.get(field) ?? 0) + by;
    h.set(field, String(next));
    return next;
  }
  async zAdd(key, member, score) {
    this.#zset(key).set(member, score);
  }
  async zTop(key, count) {
    return [...this.#zset(key).entries()]
      .map(([member, score]) => ({ member, score }))
      .sort((a, b) => b.score - a.score || a.member.localeCompare(b.member))
      .slice(0, count);
  }
  async zRank(key, member) {
    const top = await this.zTop(key, Number.MAX_SAFE_INTEGER);
    return top.findIndex((e) => e.member === member);
  }
  async zCount(key) {
    return this.#zset(key).size;
  }
  async expire() {}
}
