// style-hooks.mjs: answers exactly the three package imports of web/src/map/basemap/fonts.ts
// with stand-ins, so the site's map style builds in plain Node (export-style.mjs).
//
// fonts.ts imports the two Geist font files the map uses, by URL, and the font package's
// table of the code points each covers. The style reads only MAP_FONTS (the two family names)
// from fonts.ts, so none of the three ever reaches the style: export-style.mjs refuses a
// built style that holds a stand-in. The map's own font-faces ranges are not taken from here
// either: from M3 part 1's step 3b2 they come from the font package's own unicode.json,
// through map-font-advances.json.
//
// Registered after node-register.mjs, so Node asks these hooks first. Every other import goes
// on to node-hooks.mjs, which refuses any other package.
//
// Node's built-in modules only.

/** Marks a stand-in, so a built style can be searched for one. */
export const STAND_IN = 'snowlight-stand-in:';

const STAND_INS = new Map([
  ['@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?url', `export default ${JSON.stringify(`${STAND_IN}geist-latin-wght-normal.woff2`)};\n`],
  ['@fontsource-variable/geist/files/geist-latin-ext-wght-normal.woff2?url', `export default ${JSON.stringify(`${STAND_IN}geist-latin-ext-wght-normal.woff2`)};\n`],
  ['@fontsource-variable/geist/unicode.json', `export default { latin: ${JSON.stringify(`${STAND_IN}latin`)}, 'latin-ext': ${JSON.stringify(`${STAND_IN}latin-ext`)} };\n`],
]);

/** Where a stand-in is served from: not a file, so the hooks after these report nothing for it. */
const SCHEME = 'snowlight-style-stand-in:';

export async function resolve(specifier, context, nextResolve) {
  if (STAND_INS.has(specifier)) return { url: `${SCHEME}${encodeURIComponent(specifier)}`, shortCircuit: true };
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (typeof url === 'string' && url.startsWith(SCHEME)) {
    const source = STAND_INS.get(decodeURIComponent(url.slice(SCHEME.length)));
    if (source === undefined) throw new Error(`refused: no stand-in is named ${url}`);
    return { format: 'module', source, shortCircuit: true };
  }
  return nextLoad(url, context);
}
