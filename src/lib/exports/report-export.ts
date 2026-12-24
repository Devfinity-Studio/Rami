"use client";

import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { saveAndShareFile } from "@/lib/mobile/capacitor-files";

export interface ReportExportPayload {
  title: string;
  filePrefix: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary);
}

function escapeCsvCell(val: string | number): string {
  const str = String(val);
  if (/[",\n]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export async function exportReportCsv(payload: ReportExportPayload) {
  const lines = [
    payload.headers.map(escapeCsvCell).join(","),
    ...payload.rows.map((r) => r.map(escapeCsvCell).join(",")),
  ];
  const csv = lines.join("\r\n");
  const bytes = new TextEncoder().encode(csv);
  await saveAndShareFile({
    fileName: `${payload.filePrefix}.csv`,
    mimeType: "text/csv",
    base64Data: uint8ToBase64(bytes),
  });
}

export async function exportReportExcel(payload: ReportExportPayload) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(payload.title.slice(0, 31));

  const headerRow = ws.addRow(payload.headers);
  headerRow.font = { bold: true };
  for (const row of payload.rows) {
    ws.addRow(row);
  }

  ws.columns.forEach((col) => {
    col.width = 20;
  });

  const buffer = await wb.xlsx.writeBuffer();
  const bytes = new Uint8Array(buffer as ArrayBuffer);
  await saveAndShareFile({
    fileName: `${payload.filePrefix}.xlsx`,
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    base64Data: uint8ToBase64(bytes),
  });
}

export async function exportReportPdf(payload: ReportExportPayload) {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  doc.setFontSize(16);
  doc.text(payload.title, 40, 44);
  doc.setFontSize(10);
  doc.text(`Generated: ${new Date().toLocaleString()}`, 40, 64);

  autoTable(doc, {
    startY: 80,
    head: [payload.headers],
    body: payload.rows.map((r) => r.map((c) => String(c))),
  });

  const arrayBuf = doc.output("arraybuffer");
  await saveAndShareFile({
    fileName: `${payload.filePrefix}.pdf`,
    mimeType: "application/pdf",
    base64Data: uint8ToBase64(new Uint8Array(arrayBuf)),
  });
}
