/* global process, console, fetch, performance */
// Usage: node scripts/load-check.mjs <baseUrl> <exerciseId> <answerRef> <latex> <cookie>
// Run against a live API with a live grader; the first request warms the grader cache. Prints p95 of 100 requests.
const [base, id, ref, latex, cookie] = process.argv.slice(2);
const req = () =>
  fetch(`${base}/practice/check`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ exerciseId: Number(id), answers: { [ref]: { type: 'math', latex } } }),
  });
const warm = await req();
if (!warm.ok) throw new Error(`warm-up failed: ${warm.status}`);
const ms = [];
for (let i = 0; i < 100; i++) {
  const t = performance.now();
  const r = await req();
  await r.arrayBuffer();
  if (!r.ok) throw new Error(`request ${i}: ${r.status}`);
  ms.push(performance.now() - t);
}
ms.sort((a, b) => a - b);
console.log(`p50=${ms[49].toFixed(1)}ms p95=${ms[94].toFixed(1)}ms max=${ms[99].toFixed(1)}ms`);
process.exit(ms[94] < 300 ? 0 : 1);
