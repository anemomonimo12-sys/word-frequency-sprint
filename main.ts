// SPDX-License-Identifier: MIT
// Top-10 word frequency: one pass over the input bytes with a custom
// open-addressing hash table in typed arrays. No per-word string is
// allocated; only the ten winning words are materialised at the end.
//
// Words of up to 11 letters are encoded exactly as a base-27 integer
// (digits 1..26, so the encoding is injective for a fixed length and
// 27^11 < 2^53 keeps every step exact in a double). Equality of code
// plus length therefore proves equality of such words. Longer words
// store the code of their first 11 letters and, on a code+length match,
// are compared byte for byte over the remaining suffix (native
// Buffer.compare for long words, whose families may share a long
// prefix), so distinct words are never merged by a hash collision:
// the hash only picks the probe start.
const fs = require('node:fs');

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const names = fs.readdirSync(inDir);
let name = names[0];
for (let k = 0; k < names.length; k++) {
  if (names[k].endsWith('.in')) { name = names[k]; break; }
}
const buf = fs.readFileSync(inDir + '/' + name);
const n = buf.length;
const imul = Math.imul;

// Capacity from file size; grows (rehashing from stored hashes) if the
// distinct-word load passes 70%, so many-distinct inputs stay fast
// without over-allocating for few-distinct ones.
let cap = 1024;
while (cap < n / 10 && cap < 262144) cap <<= 1;
let mask = cap - 1;
let distinct = 0;
let codes = new Float64Array(cap);
let starts = new Int32Array(cap);
let lens = new Int32Array(cap);
let counts = new Int32Array(cap);
let hashes = new Int32Array(cap);

let i = 0;
while (i < n) {
  let c = buf[i];
  if (c < 97 || c > 122) { i++; continue; } // whitespace between words
  const st = i;
  let code = 0;
  do {
    if (i - st < 11) code = code * 27 + (c - 96);
    i++;
    if (i >= n) break;
    c = buf[i];
  } while (c >= 97 && c <= 122);
  const len = i - st;

  let h = imul(code | 0, 0x9e3779b1);
  h ^= h >>> 15;
  if (len > 11) {
    // Mix in length and sampled bytes so long-word families that share
    // a prefix do not all land on the same probe chain. Correctness
    // never depends on this: matches are verified byte for byte.
    h = imul(h ^ len ^ buf[st + len - 1], 0x85ebca6b);
    if (len > 64) {
      h = imul(h ^ buf[st + (len >> 1)] ^ (buf[st + (len >> 2)] << 8) ^
        (buf[st + ((len * 3) >> 2)] << 16), 0xc2b2ae35);
    }
    h ^= h >>> 13;
  }

  let idx = h & mask;
  for (;;) {
    const l = lens[idx];
    if (l === 0) {
      lens[idx] = len;
      starts[idx] = st;
      counts[idx] = 1;
      codes[idx] = code;
      hashes[idx] = h;
      distinct++;
      if (distinct * 10 > cap * 7) {
        const oc = codes, os = starts, ol = lens, ocn = counts, oh = hashes, ocap = cap;
        cap <<= 1;
        mask = cap - 1;
        codes = new Float64Array(cap);
        starts = new Int32Array(cap);
        lens = new Int32Array(cap);
        counts = new Int32Array(cap);
        hashes = new Int32Array(cap);
        for (let j = 0; j < ocap; j++) {
          if (ol[j] === 0) continue;
          let k = oh[j] & mask;
          while (lens[k] !== 0) k = (k + 1) & mask;
          lens[k] = ol[j];
          starts[k] = os[j];
          counts[k] = ocn[j];
          codes[k] = oc[j];
          hashes[k] = oh[j];
        }
      }
      break;
    }
    if (l === len && codes[idx] === code) {
      if (len <= 11) { counts[idx]++; break; }
      const s2 = starts[idx];
      if (len > 64) {
        if (buf.compare(buf, s2, s2 + len, st, st + len) === 0) { counts[idx]++; break; }
      } else {
        let eq = true;
        for (let j = len - 1; j >= 11; j--) {
          if (buf[st + j] !== buf[s2 + j]) { eq = false; break; }
        }
        if (eq) { counts[idx]++; break; }
      }
    }
    idx = (idx + 1) & mask;
  }
}

// Lexicographic compare of the word at (s1, l1) against (s2, l2),
// byte by byte; a word that begins another comes first.
function lexCmp(s1, l1, s2, l2) {
  const m = l1 < l2 ? l1 : l2;
  for (let j = 0; j < m; j++) {
    const d = buf[s1 + j] - buf[s2 + j];
    if (d !== 0) return d;
  }
  return l1 - l2;
}

// Keep the best ten (count descending, word ascending) in one scan of
// the table; most slots are rejected by the count threshold alone.
const topS = [], topL = [], topC = [];
for (let idx = 0; idx < cap; idx++) {
  const c = counts[idx];
  if (c === 0) continue;
  if (topC.length === 10) {
    const lc = topC[9];
    if (c < lc) continue;
    if (c === lc && lexCmp(starts[idx], lens[idx], topS[9], topL[9]) >= 0) continue;
  }
  let pos = topC.length;
  while (pos > 0) {
    const pc = topC[pos - 1];
    if (pc > c) break;
    if (pc === c && lexCmp(starts[idx], lens[idx], topS[pos - 1], topL[pos - 1]) > 0) break;
    pos--;
  }
  topS.splice(pos, 0, starts[idx]);
  topL.splice(pos, 0, lens[idx]);
  topC.splice(pos, 0, c);
  if (topC.length > 10) { topS.pop(); topL.pop(); topC.pop(); }
}

let out = '';
for (let k = 0; k < topC.length; k++) {
  out += buf.toString('latin1', topS[k], topS[k] + topL[k]) + ' ' + topC[k] + '\n';
}
const outName = name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out';
try {
  fs.writeFileSync(outDir + '/' + outName, out);
} catch (e) {
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(outDir + '/' + outName, out);
}
