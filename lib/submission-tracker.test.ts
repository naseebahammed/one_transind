import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSubmissionTrackerModel,
  compactMonthList,
  formatCompanyFollowUp,
  formatFollowUpSummary,
  type TrackerCompanyInput,
} from "./submission-tracker.ts";
import { buildSubmissionTrackerWorkbook } from "./submission-tracker-excel.ts";

test("compactMonthList collapses runs of 3+ consecutive months and separates gaps cleanly", () => {
  assert.equal(compactMonthList([]), "");
  assert.equal(compactMonthList(["Oct"]), "Oct");
  assert.equal(compactMonthList(["Oct", "Nov"]), "Oct, Nov");
  assert.equal(compactMonthList(["Jan", "Feb", "Mar", "May", "Sep", "Oct", "Nov"]), "Jan–Mar, May, Sep–Nov");
  assert.equal(
    compactMonthList(["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]),
    "Jan–Dec",
  );
});

test("buildSubmissionTrackerModel and formatFollowUpSummary list exact missing months per company", () => {
  const today = new Date(2026, 10, 15); // Nov 15, 2026 -> Jan..Nov (11 months) due for actuals, Jan..Dec (12) for budget
  const companies: TrackerCompanyInput[] = [
    { id: 1, name: "Al Manzil", sector: "re", sectorLabel: "Real Estate", propertyType: "hotel" },
    { id: 2, name: "Burger Stop", sector: "fb", sectorLabel: "Food & Beverage", propertyType: "" },
  ];

  const allEleven = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const allTwelve = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);

  const model = buildSubmissionTrackerModel({
    companies,
    year: 2026,
    today,
    filledFor: (companyId) =>
      companyId === 1
        ? {
            pnl: allEleven,
            budget: allTwelve,
            people: allEleven,
            expenses: allEleven,
          }
        : {
            pnl: new Set([0, 1, 2, 3, 4, 5, 6, 7, 8]), // missing Oct, Nov
            budget: new Set(), // missing Jan-Dec
            people: allEleven,
            expenses: allEleven,
          },
    uploadsFor: (companyId, kind) => {
      if (companyId === 2 && kind === "receipts") {
        return new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]); // missing Nov
      }
      return undefined;
    },
  });

  assert.equal(model.rows[0].completedCount, 5);
  assert.equal(model.rows[0].requiredCount, 5);

  assert.equal(model.rows[1].completedCount, 2); // people + expenses complete; propertyType, pnl, budget, receipts incomplete
  assert.equal(model.rows[1].requiredCount, 6);

  const summary = formatFollowUpSummary({
    year: model.year,
    asOfDate: model.asOfDate,
    columns: model.columns,
    rows: model.rows,
  });

  assert.doesNotMatch(summary, /Al Manzil/);
  assert.match(summary, /Burger Stop \(Food & Beverage\)/);
  assert.match(summary, /Property type: Not set on company profile/);
  assert.match(summary, /P&L: Missing Oct, Nov \(9\/11 submitted\)/);
  assert.match(summary, /Budget: Missing Jan–Dec \(0\/12 submitted\)/);
  assert.match(summary, /Takings: Missing Nov \(10\/11 submitted\)/);

  const singleReminder = formatCompanyFollowUp(model.year, model.columns, model.rows[1]);
  assert.match(singleReminder, /Pending 2026 submissions for Burger Stop/);
  assert.match(singleReminder, /- P&L: Missing Oct, Nov/);
});

test("buildSubmissionTrackerWorkbook generates Submission Matrix and Missing Items Follow-Up sheets", async () => {
  const today = new Date(2026, 2, 20); // Mar 20, 2026 -> Jan..Mar (3 months) due
  const model = buildSubmissionTrackerModel({
    companies: [
      { id: 1, name: "Al Manzil", sector: "re", sectorLabel: "Real Estate", propertyType: "hotel" },
    ],
    year: 2026,
    today,
    filledFor: () => ({
      pnl: new Set([0, 1]), // missing Mar
      budget: new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]),
      people: new Set([0, 1, 2]),
      expenses: new Set(), // missing Jan-Mar
    }),
    uploadsFor: () => undefined,
  });

  const workbook = buildSubmissionTrackerWorkbook(model);
  assert.equal(workbook.worksheets.length, 2);
  assert.equal(workbook.worksheets[0].name, "Submission Matrix");
  assert.equal(workbook.worksheets[1].name, "Missing Items Follow-Up");

  const matrixRow = workbook.worksheets[0].getRow(3);
  assert.equal(matrixRow.getCell(1).value, "Al Manzil");
  assert.equal(matrixRow.getCell(4).value, "2/3 (Missing: Mar)");
  assert.equal(matrixRow.getCell(7).value, "Missing (Jan–Mar)");

  const followUpSheet = workbook.worksheets[1];
  assert.equal(followUpSheet.rowCount, 3); // header + P&L + Expenses
  assert.equal(followUpSheet.getRow(2).getCell(3).value, "P&L");
  assert.equal(followUpSheet.getRow(2).getCell(6).value, "Mar");
  assert.equal(followUpSheet.getRow(3).getCell(3).value, "Expenses");
  assert.equal(followUpSheet.getRow(3).getCell(6).value, "Jan–Mar");

  const buffer = await workbook.xlsx.writeBuffer();
  assert.ok(buffer.byteLength > 1000);
});
