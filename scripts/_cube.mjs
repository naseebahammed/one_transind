import fs from "node:fs";
import { buildTradingSales } from "../lib/_cube_tmp.ts";
const t0 = Date.now();
const live = await buildTradingSales();
console.log("built in", Date.now() - t0, "ms; size MB", (JSON.stringify(live).length / 1e6).toFixed(1));
const file = JSON.parse(fs.readFileSync("data/v2/data/sales.json", "utf8"));
console.log("live last", live.lastDate, "partial", live.partial, "file last", file.lastDate);
console.log("months live", live.months.length, "file", file.months.length, "| dims", Object.fromEntries(Object.entries(live.dims).map(([k, v]) => [k, v.length + "/" + file.dims[k].length])));
console.log("lens", Object.fromEntries(["k1","k2","k3","k4","k5","k5b","k6","k7","k8","k9","items","custs","smen","rdl","drivers"].map((k) => [k, live[k].length + "/" + file[k].length])));
// compare net+returns per month label, excluding the months that moved (last 2)
const sumBy = (d) => { const o = {}; for (const r of d.k1) { const m = d.months[r[0]]; o[m] = (o[m] || [0, 0, 0]); o[m][0] += r[7]; o[m][1] += r[8]; o[m][2] += r[9]; } return o; };
const a = sumBy(live), b = sumBy(file); let bad = 0;
for (const m of Object.keys(b)) { const x = a[m] || [0,0,0]; const diff = x.map((v, i) => Math.abs(v - b[m][i])); if (Math.max(...diff) > 100) { bad++; console.log("DIFF", m, x, b[m]); } }
console.log("months differing >100 QAR:", bad);
process.exit(0);
