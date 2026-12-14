# Word Frequency Sprint

Node.js entry (`main.ts`, run as `node main.ts`) that reads the single
input file from the input directory (`MAKEFUN_INPUT_DIR`, default
`/input`) and writes the ten most frequent lowercase words with their
counts to the matching `.out` file in the output directory
(`MAKEFUN_OUTPUT_DIR`, default `/output`), ordered by count descending
and then lexicographically ascending.

Approach: one pass over the raw input bytes with a custom
open-addressing hash table backed by typed arrays, so no string is
allocated per word occurrence. Words of up to 11 letters are encoded
exactly as a base-27 integer (injective at a fixed length, exact in a
double), which makes code-plus-length equality a proof of word
equality. Longer words keep the code of their first 11 letters and are
verified byte for byte on a match (native `Buffer.compare` for long
words), so hash collisions can never merge distinct words. The table
grows by rehashing past 70% load, and the top ten are selected in a
single scan of the table using a count threshold, resolving ties by
byte-wise lexicographic comparison. Only the winning words are turned
into strings for output.
