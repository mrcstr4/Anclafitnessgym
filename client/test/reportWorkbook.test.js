import test from "node:test";
import assert from "node:assert/strict";
import { strFromU8, unzipSync } from "fflate";
import { reportXlsxFilename } from "../src/features/analytics/reportCsv.js";
import { buildReportXlsx } from "../src/features/analytics/reportWorkbook.js";

test("creates a valid Excel package with numeric amounts and formula-safe text cells", () => {
  const report = {
    from: "2026-12-01",
    to: "2026-12-31",
    revenueAccounts: [{
      code: "4010",
      name: '=HYPERLINK("https://example.test","open")',
      amountCents: 620
    }],
    expenseAccounts: [{ code: "5010", name: "Utilities", amountCents: 120 }],
    revenueCents: 620,
    expenseCents: 120,
    netIncomeCents: 500
  };
  const bytes = buildReportXlsx("income-statement", report);
  const files = unzipSync(bytes);
  const workbookXml = strFromU8(files["xl/workbook.xml"]);
  const worksheetXml = strFromU8(files["xl/worksheets/sheet1.xml"]);

  assert.equal(String.fromCharCode(bytes[0], bytes[1]), "PK");
  assert.ok(workbookXml.includes('name="Income Statement"'));
  assert.ok(worksheetXml.includes('<c r="D6"><v>6.2</v></c>'));
  assert.ok(worksheetXml.includes('t="inlineStr"><is><t xml:space="preserve">=HYPERLINK(&quot;https://example.test&quot;,&quot;open&quot;)'));
  assert.ok(!worksheetXml.includes("<f>"));
  assert.equal(
    reportXlsxFilename("general-ledger", {
      account: { code: "5010" },
      from: "2026-12-01",
      to: "2026-12-31"
    }),
    "ancla-general-ledger-5010-2026-12-01-to-2026-12-31.xlsx"
  );
});
