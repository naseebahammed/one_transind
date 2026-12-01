// Runs scripts/refresh-sales.mjs at set hours of the day, Qatar time. Runs as its own container (see docker-compose.yml).
// Set the hours with SALES_REFRESH_HOURS, for example "5,13" (the default): 05:00 and 13:00.
// shortcut: Qatar is fixed at UTC+3 (no daylight saving), so the offset is hard-coded; change it if the timezone ever changes.
import { spawn } from "node:child_process";

const hours = (process.env.SALES_REFRESH_HOURS ?? "5,13").split(",").map((hour) => Number(hour.trim()));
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
    const code = await new Promise((resolve) => spawn("node", ["scripts/refresh-sales.mjs"], { stdio: "inherit" }).on("exit", resolve));
    console.log(`${new Date().toISOString()} refresh ${code === 0 ? "finished" : `FAILED (exit ${code})`}`);
  }
  await new Promise((resolve) => setTimeout(resolve, 60_000));
}
