import { REPORT_TOP_CUSTOMERS_CSV, reportFileName, type CustomerReportRange, type ReportOrdersExportQuery } from "@ecommerce/shared-types";
import {
  codReport,
  codUnreconciled,
  codUnreconciledCsvRows,
  COD_CSV_HEADER,
  customerReport,
  customersCsvRows,
  CUSTOMERS_CSV_HEADER,
  gstCsvRows,
  gstReport,
  GST_CSV_HEADER,
  ordersExport,
  ORDERS_CSV_HEADER,
} from "../services/reports.service";
import { streamCsv } from "../utils/csv";
import { AppError, asyncHandler } from "../utils/errors";

export class ReportsController {
  static exportOrders = asyncHandler(async (req, res) => {
    const q = req.query as unknown as ReportOrdersExportQuery;
    await streamCsv(res, reportFileName.orders(q), ORDERS_CSV_HEADER, await ordersExport(q));
  });

  static getGst = asyncHandler(async (req, res) => {
    const { month } = req.query as { month?: string };
    res.json({ success: true, data: await gstReport(month) });
  });

  static exportGst = asyncHandler(async (req, res) => {
    const { month } = req.query as { month?: string };
    const csv = await gstCsvRows(month);
    if (!csv) throw AppError.conflict("GST is not set up. Add the store GSTIN in Settings first.");
    await streamCsv(res, reportFileName.gst(csv.month), GST_CSV_HEADER, csv.rows);
  });

  static getCustomers = asyncHandler(async (req, res) => {
    const { range } = req.query as { range: CustomerReportRange };
    res.json({ success: true, data: await customerReport(range) });
  });

  static exportCustomers = asyncHandler(async (req, res) => {
    const { range } = req.query as { range: CustomerReportRange };
    await streamCsv(res, reportFileName.customers(range), CUSTOMERS_CSV_HEADER, await customersCsvRows(range, REPORT_TOP_CUSTOMERS_CSV));
  });

  static getCod = asyncHandler(async (req, res) => {
    const { days } = req.query as unknown as { days: number };
    res.json({ success: true, data: await codReport(days) });
  });

  static getCodUnreconciled = asyncHandler(async (req, res) => {
    const { page } = req.query as unknown as { page: number };
    res.json({ success: true, ...(await codUnreconciled(page)) });
  });

  static exportCodUnreconciled = asyncHandler(async (_req, res) => {
    const csv = await codUnreconciledCsvRows();
    await streamCsv(res, reportFileName.codUnreconciled(csv.day), COD_CSV_HEADER, csv.rows);
  });
}
