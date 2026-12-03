// Code 128 barcode as SVG — the same symbology as the Skytex roll labels, so the PDA
// reads the printed stickers with no setup change. Code set C for digit pairs
// (shorter bars for roll numbers like 42520121102609), code set B for other text.
const PATTERNS = (
  "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 " +
  "123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 " +
  "232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 " +
  "313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 " +
  "111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 " +
  "111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 " +
  "114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112"
).split(" ");
const START_B = 104, START_C = 105, TO_B = 100, TO_C = 99, STOP = 106;

// Symbol values for the text (with start code and checksum, without stop).
export function code128Values(text) {
  const s = String(text ?? "");
  if (!s) return [];
  for (const ch of s) if (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) > 126) throw new Error(`Carácter no válido: ${ch}`);
  const vals = [];
  let i = 0;
  let set = /^\d{4,}/.test(s) || /^\d\d$/.test(s) ? "C" : "B";
  vals.push(set === "C" ? START_C : START_B);
  while (i < s.length) {
    const digits = /^\d+/.exec(s.slice(i))?.[0] || "";
    if (set === "B" && digits.length >= 4 && digits.length % 2 === 0) { vals.push(TO_C); set = "C"; }
    if (set === "C") {
      if (digits.length >= 2) { vals.push(parseInt(s.slice(i, i + 2), 10)); i += 2; continue; }
      vals.push(TO_B); set = "B";
    }
    vals.push(s.charCodeAt(i) - 32); i += 1;
  }
  let sum = vals[0];
  for (let k = 1; k < vals.length; k++) sum += vals[k] * k;
  vals.push(sum % 103);
  return vals;
}

// SVG markup string. module = width of the thinnest bar (px in viewBox units).
export function code128Svg(text, { height = 40, module = 2, quiet = 10 } = {}) {
  const vals = [...code128Values(text), STOP];
  let x = quiet;
  const rects = [];
  for (const v of vals) {
    const p = PATTERNS[v];
    for (let k = 0; k < p.length; k++) {
      const w = Number(p[k]) * module;
      if (k % 2 === 0) rects.push(`<rect x="${x}" y="0" width="${w}" height="${height}"/>`);
      x += w;
    }
  }
  const width = x + quiet;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" shape-rendering="crispEdges"><rect width="${width}" height="${height}" fill="#fff"/><g fill="#000">${rects.join("")}</g></svg>`;
}