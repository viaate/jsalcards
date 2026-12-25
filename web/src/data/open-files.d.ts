/** The open files' version in this build, or '' when it ships none (tools/open-files.ts). */
declare module 'virtual:snowlight/open-files' {
  const version: string;
  export default version;
}
/** The same, for the code that drops the old copies (pwa/data.ts), in a chunk of its own. */
declare module 'virtual:snowlight/open-files?kept' {
  const version: string;
  export default version;
}
