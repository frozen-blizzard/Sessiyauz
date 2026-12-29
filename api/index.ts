/**
 * Thin serverless adapter re-exporting the portable Express app.
 * No Vercel-specific dependencies are imported anywhere in server.ts.
 */
export const config = {
  maxDuration: 300,
};

export { default } from '../server.ts';
