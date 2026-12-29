// A receipt anyone can re-check: what was approved, why, what happened, and a SHA-256 over all of it.
import { stable } from './engine.mjs';
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const digest = async (body) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(stable(body))));
export async function receipt(approval, verdict, mode) {
  const body = { mode, action: approval.action, conditions: approval.conditions, factsSeen: approval.seen,
    ran: verdict.run, why: verdict.why, broken: verdict.broken, at: new Date().toISOString() };
  return { ...body, sha256: await digest(body) };
}
// Detects edits to a stored receipt. It is not a signature: whoever can rewrite it can also rehash it.
export const intact = async ({ sha256, ...body }) => (await digest(body)) === sha256;
