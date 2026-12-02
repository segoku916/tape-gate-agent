import { createServer } from "node:http";
import type { VerdictLog } from "./verdicts.js";

/**
 * Dashboard skeleton: a single static page + the verdict log as JSON.
 * Day-5 work packages this page as a TapeOut DeWEB site (TAP-10 container);
 * the hosted server here is the fallback and the local dev view.
 */

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>TapeGate Agent — circuit verdicts</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
 body{font-family:system-ui,sans-serif;margin:2rem;background:#0b0e14;color:#e6e6e6}
 h1{font-size:1.3rem} .pass{color:#4ade80} .fail{color:#f87171}
 table{border-collapse:collapse;width:100%} td,th{border-bottom:1px solid #263043;padding:.35rem .5rem;text-align:left;font-size:.85rem}
 code{color:#93c5fd}
</style></head><body>
<h1>TapeGate Agent — every trade, judged by your own circuits</h1>
<p>Each row is one decision. Circuit verdicts are reproducible by anyone:
pick a row, take its processor + circuit IDs + input bytes, and re-run
<code>eval</code> — a free read call on X Layer.</p>
<div id="meta"></div>
<table><thead><tr><th>Time</th><th>Direction</th><th>Price</th>
<th>Signals T/V/L</th><th>Bits</th><th>Failed checks</th><th>Action</th><th>Tx</th></tr></thead>
<tbody id="rows"></tbody></table>
<script>
async function load(){
  const r = await fetch('/api/verdicts'); const data = await r.json();
  document.getElementById('meta').textContent =
    'processor: ' + data.processor + ' | guardian: ' + data.guardian;
  document.getElementById('rows').innerHTML = data.verdicts.slice().reverse().map(v =>
    '<tr><td>'+v.at+'</td><td>'+v.direction+'</td><td>'+v.price+'</td><td>'+
    (v.signals.trendOk?'1':'0')+'/'+(v.signals.volatilityOk?'1':'0')+'/'+(v.signals.liquidityOk?'1':'0')+
    '</td><td class="'+(v.bits===0?'pass':'fail')+'">'+(v.bits===null?'—':v.bits)+'</td><td>'+
    v.failedChecks.join('; ')+'</td><td>'+v.action+'</td><td>'+
    (v.txHash?('<code>'+v.txHash.slice(0,10)+'…</code>'):'')+'</td></tr>').join('');
}
load(); setInterval(load, 10000);
</script></body></html>`;

export function startDashboard(port: number, log: VerdictLog, meta: { processor?: string; guardian?: string }): void {
  const server = createServer((req, res) => {
    if (req.url === "/api/verdicts") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          processor: meta.processor ?? "not configured yet",
          guardian: meta.guardian ?? "not configured yet",
          verdicts: log.all(),
        }),
      );
    } else if (req.url === "/" || req.url === "/index.html") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(PAGE);
    } else {
      res.writeHead(404);
      res.end("not found");
    }
  });
  server.listen(port, () => console.log(`[dashboard] http://localhost:${port}`));
}
