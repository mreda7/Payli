/**
 * Prints the "E2E proofs" comment body from the reports of `captureProof`, or nothing when no
 * screen was captured. Run by the CI `proofs` job:
 *   node e2e/proof-comment.ts <proof dir> <image base URL> <commit sha>
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { renderComment, type ProofReport } from './proof-report.ts';

const [dir, imageBaseUrl, sha] = process.argv.slice(2);
if (!dir || !imageBaseUrl || !sha) {
  console.error('Usage: node e2e/proof-comment.ts <proof dir> <image base URL> <commit sha>');
  process.exit(2);
}

const files = (await readdir(dir)).filter((file) => file.endsWith('.json')).sort();
const reports = await Promise.all(
  files.map(async (file) => JSON.parse(await readFile(join(dir, file), 'utf8')) as ProofReport),
);
process.stdout.write(renderComment(reports, { imageBaseUrl, sha }));
