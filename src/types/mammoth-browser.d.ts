declare module 'mammoth/mammoth.browser.js' {
  export function extractRawText(input: {
    arrayBuffer: ArrayBuffer;
  }): Promise<{ value: string; messages: unknown[] }>;
  const mammothBrowser: {
    extractRawText: typeof extractRawText;
  };
  export default mammothBrowser;
}
