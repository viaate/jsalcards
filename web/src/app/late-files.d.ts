/**
 * The files of a module the page loads when it is first needed, as this build
 * serves them (tools/chunk-url.ts chunkFiles): its chunk, and the chunks it
 * imports that the chunk asking may not have yet. None on the dev server.
 */
declare module 'virtual:snowlight/files/*' {
  const files: readonly string[];
  export default files;
}
