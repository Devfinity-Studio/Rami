"use client";

import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { saveAndShareFile } from "@/lib/mobile/capacitor-files";

export interface PayslipPdfInput {
  period: string;
  employeeNameSnapshot: string;
  employeeCodeSnapshot: string | null;
  payType: string;
  workedDays: number;
  absentDays: number;
  baseSalaryMinor: number;
  sharesMinor: number;
  grossPayMinor: number;
  standardDeductionMinor: number;
  loanDeductionMinor: number;
  netPayMinor: number;
}

function fmt(minor: number): string {
  return `INR ${(minor / 100).toFixed(2)}`;
}

export async function downloadPayslipPdf(payslip: PayslipPdfInput) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });

  doc.setFontSize(18);
  doc.text("Rami Operations — Itemized Payslip", 40, 50);

  doc.setFontSize(11);
  doc.text(`Pay Period: ${payslip.period}`, 40, 80);
  doc.text(
    `Employee: ${payslip.employeeNameSnapshot}${payslip.employeeCodeSnapshot ? ` (${payslip.employeeCodeSnapshot})` : ""}`,
    40,
    98,
  );
  doc.text(
    `Pay Type: ${payslip.payType} · Worked Days: ${payslip.workedDays} · Absent Days: ${payslip.absentDays}`,
    40,
    116,
  );

  autoTable(doc, {
    startY: 140,
    head: [["Line Item", "Category", "Amount"]],
    body: [
      ["Base Salary", "Earnings", fmt(payslip.baseSalaryMinor)],
      ["Approved Percentage Shares", "Earnings", fmt(payslip.sharesMinor)],
      ["Gross Pay", "Subtotal", fmt(payslip.grossPayMinor)],
      [
        "Standard Deductions",
        "Deduction",
        `-${fmt(payslip.standardDeductionMinor)}`,
      ],
      ["Loan EMI Deduction", "Deduction", `-${fmt(payslip.loanDeductionMinor)}`],
      ["Net Pay", "Total Payout", fmt(payslip.netPayMinor)],
    ],
  });

  const arrayBuf = doc.output("arraybuffer");
  const bytes = new Uint8Array(arrayBuf);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  const base64Data = btoa(binary);
  const safeName = `payslip-${payslip.period}-${payslip.employeeCodeSnapshot ?? "emp"}.pdf`;

  await saveAndShareFile({
    fileName: safeName,
    mimeType: "application/pdf",
    base64Data,
  });
}
