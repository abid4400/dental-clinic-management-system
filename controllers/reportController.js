const Setting = require('../models/Setting');
const reportService = require('../services/reportService');
const { logActivity } = require('../services/activityService');

exports.index = (req, res) => {
  res.render('reports/index', {
    title: 'Reports',
    types: reportService.REPORT_TYPES,
    periods: reportService.PERIODS,
  });
};

/**
 * GET /reports/generate?type=&period=&from=&to=&format=html|pdf|xlsx|csv
 */
exports.generate = async (req, res, next) => {
  try {
    const type = reportService.REPORT_TYPES.includes(req.query.type) ? req.query.type : 'tasks';
    const period = reportService.PERIODS.includes(req.query.period) ? req.query.period : 'monthly';
    const format = ['html', 'pdf', 'xlsx', 'csv'].includes(req.query.format) ? req.query.format : 'html';

    const range = reportService.resolvePeriod(period, req.query.from, req.query.to);
    const clinic = await Setting.get();
    const report = await reportService.buildReport(type, range, clinic.currency);
    const meta = { clinicName: clinic.clinicName, start: range.start, end: range.end };

    logActivity(req, 'report.generated', {
      description: `Generated ${type} report (${period}, ${format})`,
    });

    const filename = `${type}-report-${range.start.toISOString().slice(0, 10)}`;

    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
      return res.send(reportService.toCsv(report));
    }
    if (format === 'xlsx') {
      const buffer = await reportService.toXlsx(report, meta);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`);
      return res.send(Buffer.from(buffer));
    }
    if (format === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${filename}.pdf"`);
      return reportService.toPdf(report, meta, res);
    }

    // Print-friendly HTML view
    res.render('reports/view', {
      title: report.title,
      report,
      meta,
      query: { type, period, from: req.query.from || '', to: req.query.to || '' },
    });
  } catch (err) {
    next(err);
  }
};
