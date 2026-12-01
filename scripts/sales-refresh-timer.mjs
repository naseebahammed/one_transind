// Runs scripts/refresh-sales.mjs and then scripts/build-v2-sales.mjs at set hours of the day, Qatar time. Runs as its own container (see docker-compose.yml).
// Default: every 3 hours (01:00, 04:00 ... 22:00), matching how often the Oracle sync loads the ERP table. Change with SALES_REFRESH_HOURS, for example "5,13".
// shortcut: Qatar is fixed at UTC+3 (no daylight saving), so the offset is hard-coded; change it if the timezone ever changes.
import { spawn } from "node:child_process";

const hours = (process.env.SALES_REFRESH_HOURS ?? "1,4,7,10,13,16,19,22").split(",").map((hour) => Number(hour.trim()));
if (!hours.length || hours.some((hour) => !Number.isInteger(hour) || hour < 0 || hour > 23)) {
  console.error(`SALES_REFRESH_HOURS must be whole hours from 0 to 23, like "5,13". Got: ${process.env.SALES_REFRESH_HOURS}`);
  process.exit(1);
}

const qatarHourStamp = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 13); // "2026-12-01T05"
let lastRun = "";
console.log(`${new Date().toISOString()} sales refresh timer started, hours (Qatar time): ${hours.join(", ")}`);
for (;;) {
  const stamp = qatarHourStamp();
  if (hours.includes(Number(stamp.slice(11))) && stamp !== lastRun) {
    lastRun = stamp;
    console.log(`${new Date().toISOString()} refresh starting`);
    // The v2 trading dashboard's file is built from the refreshed rollups, so it only runs when the refresh succeeded.
    for (const script of ["refresh-sales", "build-v2-sales"]) {
      const code = await new Promise((resolve) => spawn("node", [`scripts/${script}.mjs`], { stdio: "inherit" }).on("exit", resolve));
      console.log(`${new Date().toISOString()} ${script} ${code === 0 ? "finished" : `FAILED (exit ${code})`}`);
      if (code !== 0) break;
    }
  }
  await new Promise((resolve) => setTimeout(resolve, 60_000));
}
