import { strToU8, zipSync } from "fflate";
import { buildReportRows } from "./reportCsv.js";

const spreadsheetNamespace = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const relationshipNamespace = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const packageRelationshipNamespace = "http://schemas.openxmlformats.org/package/2006/relationships";

function escapeXml(value) {
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function columnName(index) {
  let name = "";
  let column = index;
  while (column >= 0) {
    name = String.fromCharCode((column % 26) + 65) + name;
    column = Math.floor(column / 26) - 1;
  }
  return name;
}

function cellXml(value, reference) {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("Report values must be finite numbers.");
    return `<c r="${reference}"><v>${value}</v></c>`;
  }
  if (typeof value === "boolean") {
    return `<c r="${reference}" t="b"><v>${value ? 1 : 0}</v></c>`;
  }
  return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

function worksheetXml(rows) {
  if (rows.length > 1048576) {
    throw new RangeError("The report exceeds Excel's worksheet row limit.");
  }
  const columnCount = rows.reduce((largest, row) => Math.max(largest, row.length), 1);
  const widths = Array.from({ length: columnCount }, (_, columnIndex) => {
    const largestCell = rows.reduce((largest, row) => {
      const value = row[columnIndex];
      return Math.max(largest, value === null || value === undefined ? 0 : String(value).length);
    }, 0);
    return Math.max(12, Math.min(42, largestCell + 2));
  });
  const columns = widths.map((width, index) => (
    `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`
  )).join("");
  const sheetRows = rows.map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => (
      cellXml(value, `${columnName(columnIndex)}${rowIndex + 1}`)
    )).join("");
    return `<row r="${rowIndex + 1}">${cells}</row>`;
  }).join("");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    + `<worksheet xmlns="${spreadsheetNamespace}">`
    + `<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>`
    + `<cols>${columns}</cols><sheetData>${sheetRows}</sheetData>`
    + `<pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>`
    + `</worksheet>`;
}

export function buildReportXlsx(reportType, report) {
  const rows = buildReportRows(reportType, report);
  const sheetName = escapeXml(String(rows[0]?.[1] || "Report").slice(0, 31));
  const files = {
    "[Content_Types].xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
      + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
      + `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`
      + `<Default Extension="xml" ContentType="application/xml"/>`
      + `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>`
      + `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      + `</Types>`,
    "_rels/.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
      + `<Relationships xmlns="${packageRelationshipNamespace}">`
      + `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>`
      + `</Relationships>`,
    "xl/workbook.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
      + `<workbook xmlns="${spreadsheetNamespace}" xmlns:r="${relationshipNamespace}">`
      + `<sheets><sheet name="${sheetName}" sheetId="1" r:id="rId1"/></sheets>`
      + `</workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
      + `<Relationships xmlns="${packageRelationshipNamespace}">`
      + `<Relationship Id="rId1" Type="${relationshipNamespace}/worksheet" Target="worksheets/sheet1.xml"/>`
      + `</Relationships>`,
    "xl/worksheets/sheet1.xml": worksheetXml(rows)
  };
  return zipSync(Object.fromEntries(
    Object.entries(files).map(([path, contents]) => [path, strToU8(contents)])
  ));
}
