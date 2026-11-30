import assert from "node:assert/strict";
import test from "node:test";
import { salonPdfDay } from "./pos-pdf.ts";

const report = `Printed on: 29/11/2026 22:01:08
Totals and Sales Tax for 29/11/2026 for All Computers
Total QAR3,709.50
Payment
Name In Out Net
American Express QAR0.00 QAR0.00 QAR0.00
Cash QAR0.00 QAR364.00 -QAR364.00
ﻧﻘﺪ Cash QAR600.00 QAR0.00 QAR600.00
Check QAR250.00 QAR0.00 QAR250.00
ﻣﺎﺳﺘﺮ ﻛﺎﺭﺩ MasterCard QAR218.00 QAR0.00 QAR218.00
ﻓﻴﺰﺍ Visa QAR3,005.50 QAR0.00 QAR3,005.50
Employee Details
`;

test("a day of salon takings is read into the deposit-book lines", () => {
  const day = salonPdfDay(report);
  assert.ok(!("error" in day));
  assert.equal(day.date, "2026-11-29");
  assert.deepEqual(day.rows, [
    { date: "2026-11-29", line: "cash sales", value: 236 },
    { date: "2026-11-29", line: "check", value: 250 },
    { date: "2026-11-29", line: "credit card sales", value: 3223.5 },
  ]);
});

test("a PDF whose payments do not add up to its total is refused", () => {
  assert.match((salonPdfDay(report.replace("QAR3,709.50", "QAR3,800.00")) as { error: string }).error, /add up/);
  assert.match((salonPdfDay("nothing") as { error: string }).error, /not a Totals/);
});
