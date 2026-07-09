const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');
const Task = require('../models/Task');
const Patient = require('../models/Patient');
const Appointment = require('../models/Appointment');
const InventoryItem = require('../models/InventoryItem');
const TreatmentRecord = require('../models/TreatmentRecord');
const User = require('../models/User');
const { ROLES } = require('../config/roles');
const { fmtDate, fmtDateTime } = require('../utils/dates');

const REPORT_TYPES = ['tasks', 'appointments', 'patients', 'inventory', 'revenue', 'dentists'];
const PERIODS = ['daily', 'weekly', 'monthly', 'yearly', 'custom'];

/** Resolve a period keyword (or custom from/to) into a concrete date range. */
function resolvePeriod(period, from, to) {
  const now = new Date();
  const end = to ? new Date(`${to}T23:59:59.999`) : now;
  let start;
  switch (period) {
    case 'daily':
      start = new Date(now);
      start.setHours(0, 0, 0, 0);
      break;
    case 'weekly':
      start = new Date(now.getTime() - 7 * 86400000);
      break;
    case 'yearly':
      start = new Date(now.getFullYear(), 0, 1);
      break;
    case 'custom':
      start = from ? new Date(from) : new Date(now.getTime() - 30 * 86400000);
      break;
    case 'monthly':
    default:
      start = new Date(now.getFullYear(), now.getMonth(), 1);
  }
  return { start, end };
}

/**
 * Build a report dataset: { title, range, columns: [{key,label}], rows,
 * summary: [{label, value}] }. Rows contain already-formatted strings.
 */
async function buildReport(type, { start, end }, currency = 'USD') {
  const inRange = (field) => ({ [field]: { $gte: start, $lte: end } });
  const money = (n) => `${currency} ${Number(n || 0).toFixed(2)}`;

  switch (type) {
    case 'tasks': {
      const tasks = await Task.find(inRange('createdAt'))
        .sort({ createdAt: 1 })
        .populate('patient', 'fullName')
        .populate('assignedDentist', 'name username');
      const completed = tasks.filter((t) => t.status === 'completed').length;
      const overdue = tasks.filter((t) => t.isOverdue && ['pending', 'in-progress'].includes(t.status)).length;
      return {
        title: 'Task Report',
        columns: [
          { key: 'title', label: 'Task' },
          { key: 'patient', label: 'Patient' },
          { key: 'dentist', label: 'Dentist' },
          { key: 'category', label: 'Category' },
          { key: 'priority', label: 'Priority' },
          { key: 'status', label: 'Status' },
          { key: 'due', label: 'Due' },
        ],
        rows: tasks.map((t) => ({
          title: t.title,
          patient: t.patient ? t.patient.fullName : t.patientName || '—',
          dentist: t.assignedDentist ? t.assignedDentist.name || t.assignedDentist.username : t.doctorName || '—',
          category: t.category,
          priority: t.priority,
          status: t.status,
          due: t.effectiveDueDate ? fmtDateTime(t.effectiveDueDate) : '—',
        })),
        summary: [
          { label: 'Total tasks', value: tasks.length },
          { label: 'Completed', value: completed },
          { label: 'Overdue', value: overdue },
          { label: 'Completion rate', value: tasks.length ? `${Math.round((completed / tasks.length) * 100)}%` : '—' },
        ],
      };
    }

    case 'appointments': {
      const appts = await Appointment.find(inRange('start'))
        .sort({ start: 1 })
        .populate('patient', 'fullName')
        .populate('dentist', 'name username');
      const byStatus = (s) => appts.filter((a) => a.status === s).length;
      return {
        title: 'Appointment Report',
        columns: [
          { key: 'when', label: 'Date & Time' },
          { key: 'patient', label: 'Patient' },
          { key: 'dentist', label: 'Dentist' },
          { key: 'treatment', label: 'Treatment' },
          { key: 'room', label: 'Room' },
          { key: 'status', label: 'Status' },
          { key: 'cost', label: 'Cost' },
        ],
        rows: appts.map((a) => ({
          when: fmtDateTime(a.start),
          patient: a.patient ? a.patient.fullName : '—',
          dentist: a.dentist ? a.dentist.name || a.dentist.username : '—',
          treatment: a.treatment,
          room: a.room || '—',
          status: a.status,
          cost: a.cost ? money(a.cost) : '—',
        })),
        summary: [
          { label: 'Total appointments', value: appts.length },
          { label: 'Completed', value: byStatus('completed') },
          { label: 'Cancelled', value: byStatus('cancelled') },
          { label: 'Missed', value: byStatus('missed') },
        ],
      };
    }

    case 'patients': {
      const patients = await Patient.find(inRange('createdAt')).sort({ createdAt: 1 });
      return {
        title: 'Patient Registration Report',
        columns: [
          { key: 'patientId', label: 'ID' },
          { key: 'name', label: 'Name' },
          { key: 'age', label: 'Age' },
          { key: 'gender', label: 'Gender' },
          { key: 'phone', label: 'Phone' },
          { key: 'insurance', label: 'Insurance' },
          { key: 'registered', label: 'Registered' },
        ],
        rows: patients.map((p) => ({
          patientId: p.patientId,
          name: p.fullName,
          age: p.age != null ? p.age : '—',
          gender: p.gender || '—',
          phone: p.phone,
          insurance: (p.insurance && p.insurance.provider) || '—',
          registered: fmtDate(p.createdAt),
        })),
        summary: [{ label: 'New patients in period', value: patients.length }],
      };
    }

    case 'inventory': {
      const items = await InventoryItem.find({}).sort({ name: 1 });
      const low = items.filter((i) => i.isLowStock).length;
      const value = items.reduce((sum, i) => sum + i.quantity * (i.unitCost || 0), 0);
      return {
        title: 'Inventory Report',
        columns: [
          { key: 'name', label: 'Item' },
          { key: 'category', label: 'Category' },
          { key: 'quantity', label: 'Stock' },
          { key: 'minQuantity', label: 'Min' },
          { key: 'status', label: 'Status' },
          { key: 'supplier', label: 'Supplier' },
          { key: 'expiry', label: 'Expiry' },
          { key: 'value', label: 'Value' },
        ],
        rows: items.map((i) => ({
          name: i.name,
          category: i.category,
          quantity: `${i.quantity} ${i.unit}`,
          minQuantity: i.minQuantity,
          status: i.isExpired ? 'EXPIRED' : i.isLowStock ? 'LOW' : 'ok',
          supplier: (i.supplier && i.supplier.name) || '—',
          expiry: i.expiryDate ? fmtDate(i.expiryDate) : '—',
          value: money(i.quantity * (i.unitCost || 0)),
        })),
        summary: [
          { label: 'Distinct items', value: items.length },
          { label: 'Low stock', value: low },
          { label: 'Total stock value', value: money(value) },
        ],
      };
    }

    case 'revenue': {
      const records = await TreatmentRecord.find(inRange('visitDate'))
        .sort({ visitDate: 1 })
        .populate('patient', 'fullName patientId')
        .populate('dentist', 'name username');
      const total = records.reduce((sum, r) => sum + (r.cost || 0), 0);
      return {
        title: 'Revenue Report',
        columns: [
          { key: 'date', label: 'Date' },
          { key: 'invoice', label: 'Invoice' },
          { key: 'patient', label: 'Patient' },
          { key: 'dentist', label: 'Dentist' },
          { key: 'treatment', label: 'Treatment' },
          { key: 'amount', label: 'Amount' },
        ],
        rows: records.map((r) => ({
          date: fmtDate(r.visitDate),
          invoice: r.invoiceNumber,
          patient: r.patient ? `${r.patient.fullName} (${r.patient.patientId})` : '—',
          dentist: r.dentist ? r.dentist.name || r.dentist.username : '—',
          treatment: r.treatment,
          amount: money(r.cost),
        })),
        summary: [
          { label: 'Billed visits', value: records.length },
          { label: 'Total revenue', value: money(total) },
          { label: 'Average per visit', value: records.length ? money(total / records.length) : '—' },
        ],
      };
    }

    case 'dentists': {
      const dentists = await User.find({ role: ROLES.DENTIST }).sort({ name: 1 });
      const rows = await Promise.all(
        dentists.map(async (d) => {
          const [appts, completedAppts, records, revenueAgg] = await Promise.all([
            Appointment.countDocuments({ dentist: d._id, ...inRange('start') }),
            Appointment.countDocuments({ dentist: d._id, status: 'completed', ...inRange('start') }),
            TreatmentRecord.countDocuments({ dentist: d._id, ...inRange('visitDate') }),
            TreatmentRecord.aggregate([
              { $match: { isDeleted: { $ne: true }, dentist: d._id, visitDate: { $gte: start, $lte: end } } },
              { $group: { _id: null, total: { $sum: '$cost' }, avgDuration: { $avg: '$durationMinutes' } } },
            ]),
          ]);
          const agg = revenueAgg[0] || {};
          return {
            dentist: d.name || d.username,
            specialization: d.specialization || '—',
            appointments: appts,
            completed: completedAppts,
            visits: records,
            avgDuration: agg.avgDuration ? `${Math.round(agg.avgDuration)} min` : '—',
            revenue: money(agg.total || 0),
          };
        })
      );
      return {
        title: 'Dentist Performance Report',
        columns: [
          { key: 'dentist', label: 'Dentist' },
          { key: 'specialization', label: 'Specialization' },
          { key: 'appointments', label: 'Appointments' },
          { key: 'completed', label: 'Completed' },
          { key: 'visits', label: 'Recorded Visits' },
          { key: 'avgDuration', label: 'Avg Treatment Time' },
          { key: 'revenue', label: 'Revenue' },
        ],
        rows,
        summary: [{ label: 'Dentists', value: rows.length }],
      };
    }

    default:
      throw Object.assign(new Error('Unknown report type'), { status: 400 });
  }
}

// ---------- Exporters ----------

function toCsv(report) {
  const esc = (v) => {
    const s = String(v == null ? '' : v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [report.columns.map((c) => esc(c.label)).join(',')];
  report.rows.forEach((row) => lines.push(report.columns.map((c) => esc(row[c.key])).join(',')));
  return '﻿' + lines.join('\n'); // BOM so Excel opens UTF-8 correctly
}

async function toXlsx(report, meta) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = meta.clinicName || 'Dental Clinic';
  const sheet = workbook.addWorksheet(report.title.slice(0, 31));

  sheet.addRow([report.title]).font = { bold: true, size: 14 };
  sheet.addRow([`${meta.clinicName || ''}  ·  ${fmtDate(meta.start)} – ${fmtDate(meta.end)}`]).font = { color: { argb: 'FF64748B' } };
  sheet.addRow([]);

  const header = sheet.addRow(report.columns.map((c) => c.label));
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D9488' } };
  });

  report.rows.forEach((row) => sheet.addRow(report.columns.map((c) => row[c.key])));

  sheet.addRow([]);
  report.summary.forEach((s) => {
    const r = sheet.addRow([s.label, String(s.value)]);
    r.getCell(1).font = { bold: true };
  });

  report.columns.forEach((c, i) => {
    const width = Math.max(c.label.length, ...report.rows.map((r) => String(r[c.key] || '').length));
    sheet.getColumn(i + 1).width = Math.min(40, width + 3);
  });

  return workbook.xlsx.writeBuffer();
}

function toPdf(report, meta, res) {
  const doc = new PDFDocument({ size: 'A4', margin: 40, layout: report.columns.length > 6 ? 'landscape' : 'portrait' });
  doc.pipe(res);

  const teal = '#0d9488';
  const muted = '#64748b';
  const pageWidth = doc.page.width - 80;

  doc.fillColor(teal).fontSize(16).font('Helvetica-Bold').text(meta.clinicName || 'Dental Clinic');
  doc.fillColor(muted).fontSize(9).font('Helvetica')
    .text(`${report.title}  ·  ${fmtDate(meta.start)} – ${fmtDate(meta.end)}  ·  generated ${fmtDateTime(new Date())}`);
  doc.moveDown(0.4);
  doc.moveTo(40, doc.y).lineTo(40 + pageWidth, doc.y).lineWidth(1.25).strokeColor(teal).stroke();
  doc.moveDown(0.6);

  // Summary chips
  doc.fontSize(9);
  report.summary.forEach((s) => {
    doc.fillColor('#334155').font('Helvetica-Bold').text(`${s.label}: `, { continued: true }).font('Helvetica').text(String(s.value));
  });
  doc.moveDown(0.6);

  // Table
  const colWidth = pageWidth / report.columns.length;
  const drawHeader = () => {
    const y = doc.y;
    doc.rect(40, y - 2, pageWidth, 16).fill(teal);
    doc.fillColor('white').fontSize(7.5).font('Helvetica-Bold');
    report.columns.forEach((c, i) => {
      doc.text(c.label.toUpperCase(), 44 + i * colWidth, y + 2, { width: colWidth - 8, ellipsis: true });
    });
    doc.y = y + 18;
  };

  drawHeader();
  doc.font('Helvetica').fontSize(8);
  report.rows.forEach((row, idx) => {
    if (doc.y > doc.page.height - 70) {
      doc.addPage();
      drawHeader();
      doc.font('Helvetica').fontSize(8);
    }
    const y = doc.y;
    if (idx % 2) {
      doc.rect(40, y - 2, pageWidth, 14).fillOpacity(0.5).fill('#f1f5f9').fillOpacity(1);
    }
    doc.fillColor('#1e293b');
    let rowHeight = 12;
    report.columns.forEach((c, i) => {
      const h = doc.heightOfString(String(row[c.key] == null ? '' : row[c.key]), { width: colWidth - 8 });
      rowHeight = Math.max(rowHeight, Math.min(h, 24));
      doc.text(String(row[c.key] == null ? '' : row[c.key]), 44 + i * colWidth, y, {
        width: colWidth - 8,
        height: 24,
        ellipsis: true,
      });
    });
    doc.y = y + rowHeight + 4;
  });

  if (!report.rows.length) {
    doc.fillColor(muted).text('No data for the selected period.', 40, doc.y + 8);
  }

  doc.fillColor('#94a3b8').fontSize(7)
    .text('Confidential — for internal clinical use only.', 40, doc.page.height - 50, { width: pageWidth, align: 'center' });
  doc.end();
}

module.exports = { REPORT_TYPES, PERIODS, resolvePeriod, buildReport, toCsv, toXlsx, toPdf };
