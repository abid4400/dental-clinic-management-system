# Clinic Management System — Architecture & Conventions

Reference for anyone extending the codebase: stack, conventions, design
system, and data-model catalogue. Follow these conventions so new modules
stay consistent with the rest of the application.

## Project

Node.js + Express 4 + Mongoose 8 + EJS (express-ejs-layouts) + Tailwind CSS 3
(compiled via CLI, `darkMode: 'class'`) + Passport (local strategy, sessions in
Mongo). Server-rendered MVC with a small JSON API. No frontend framework —
vanilla JS progressive enhancement only.

Project root: the current working directory. All paths below are relative to it.

## Ground rules

1. Follow MVC: routes → controller functions → models/services. No business
   logic in routes or views.
2. Every page must be responsive (mobile → desktop), dark-mode correct
   (`dark:` variants come free if you use the design-system classes), and
   accessible (labels on inputs, `aria-label` on icon-only buttons).
3. Server-side validation on every mutating handler; never trust the client.
4. Before committing, `node --check` changed JS files and compile-check EJS:
   `node -e "const ejs=require('ejs'),fs=require('fs');const f='views/X.ejs';ejs.compile(fs.readFileSync(f,'utf8'),{filename:f})"`

## Route/controller conventions

```js
const express = require('express');
const router = express.Router();
const { authorize } = require('../middleware/authorize');       // page routes
const { authorizeApi } = require('../middleware/authorize');    // API routes
const { PERMISSIONS } = require('../config/roles');

router.get('/', authorize(...PERMISSIONS.viewPatients), controller.list);
```

- `authorize(...roles)` redirects to login / dashboard on failure; it performs
  the auth check itself (no need to also use `isAuthenticated`). Admin always
  passes. `PERMISSIONS` keys: manageUsers, viewAnalytics, generateReports,
  assignTasks, registerPatients, viewPatients, editPatients, deletePatients,
  scheduleAppointments, checkInPatients, viewAppointments, updateTreatmentNotes,
  createPrescriptions, viewPrescriptions, viewTasks, manageTasks,
  updateTaskProgress, manageInventory, viewInventory, manageSettings,
  viewActivityLogs.
- Controllers: `exports.list = async (req, res, next) => { try { ... } catch (err) { next(err); } }`.
  On success of a mutation: `req.flash('success_msg', '...')` + redirect.
  On validation error: `req.flash('error_msg', err.message)` + redirect back.
- Forms use POST + method-override for PUT/DELETE:
  `<form action="/patients/<%= p._id %>?_method=PUT" method="POST">`.
- **Every form must include** `<input type="hidden" name="_csrf" value="<%= csrfToken %>">`.
  JSON fetch() calls: use the global `appFetch(url, {method, body})` helper
  (adds the CSRF header automatically) — defined in `public/js/app.js`.
- Destructive forms: add `data-confirm="Message shown in the dialog"` to the
  `<form>` — a styled confirmation modal handles it (no `onsubmit=confirm`).
- Audit + notify after successful mutations:
  ```js
  const { logActivity } = require('../services/activityService');
  const { notifyUser, notifyRole } = require('../services/notificationService');
  logActivity(req, 'patient.created', { entityType: 'Patient', entityId: doc._id, description: `Registered ${doc.fullName}` });
  notifyUser(dentistId, { type: 'task-assigned', title: 'New task assigned', message: task.title, link: `/tasks/${task._id}/edit` });
  ```
  Both are fire-and-forget safe (never throw).
- Email (where the module spec says so): `const { sendMail } = require('../services/emailService');`
  `await sendMail({ to, subject, title, html, clinicName: res.locals.clinic?.clinicName })` —
  degrades to console logging when SMTP is unconfigured; never throws.
- Pagination:
  ```js
  const { parsePage, buildPagination } = require('../utils/pagination');
  const { page, limit, skip } = parsePage(req.query, 15);
  const [items, total] = await Promise.all([Model.find(q).sort(...).skip(skip).limit(limit), Model.countDocuments(q)]);
  res.render('x/index', { title: '...', items, pagination: buildPagination(page, limit, total, req) });
  ```
  Then `<%- include('../partials/pagination') %>` at the bottom of the list.
- File uploads (multer, memory storage → base64 data URI):
  ```js
  const upload = require('../middleware/upload');          // images only, 3MB
  const { uploadDocument } = require('../middleware/upload'); // images+PDF, 10MB
  const { fileToDataUri } = require('../utils/datauri');
  router.post('/', upload.single('photo'), controller.create); // req.file → fileToDataUri(req.file)
  ```
  Forms with files need `enctype="multipart/form-data"`.

## View conventions

- Default layout (`layouts/layout`) is applied automatically: sidebar + topbar +
  flash toasts. Render with `res.render('module/view', { title: 'Page Title', ... })`.
  Auth/public pages override: `{ layout: 'layouts/auth' }` or `{ layout: false }`.
- Locals available in EVERY view: `currentUser`, `currentPath`, `clinic`
  (`clinicName, tagline, logo, address, phone, email, currency, workingHours, holidays`),
  `can('permissionKey')`, `roleLabels` (map role→label), `csrfToken`,
  `unreadNotifications`, and `fmt` with `fmt.fmtDate(d)`, `fmt.fmtTime(d)`,
  `fmt.fmtDateTime(d)`, `fmt.timeAgo(d)`, `fmt.toInputDateTime(d)`,
  `fmt.toInputDate(d)` (for `<input type="date|datetime-local">` values).
- EJS include paths are **relative to the view file**: from `views/patients/index.ejs`
  use `<%- include('../partials/icon', { name: 'patients', cls: 'w-5 h-5' }) %>`.
- Icons: `include('../partials/icon', { name, cls })`. Available names:
  dashboard, patients, calendar, tasks, kanban, users, inventory, reports,
  analytics, prescription, settings, bell, search, logout, plus, edit, trash,
  eye, clock, check, x, chevron-down, chevron-left, chevron-right, menu, sun,
  moon, download, upload, print, activity, tooth, mail, phone, user,
  exclamation, info. (Unknown names render the info icon.)
- Page skeleton:
  ```html
  <div class="page-header">
    <div>
      <h1 class="page-title">Patients</h1>
      <p class="page-subtitle">Manage patient records</p>
    </div>
    <a href="/patients/new" class="btn-primary"><%- include('../partials/icon', {name:'plus', cls:'w-4 h-4'}) %> New Patient</a>
  </div>
  ```
- **Design-system classes (use these, avoid ad-hoc utility soup):**
  `card`, `card-hover`, `card-header`, `card-title`, `card-body`;
  `btn-primary`, `btn-secondary`, `btn-danger`, `btn-ghost`, `btn-sm`;
  `form-label`, `form-input`, `form-select`, `form-hint`, `form-error`;
  `badge-slate|teal|emerald|amber|rose|sky|violet`;
  `table-wrap` > `table` (styled thead/td/tr included);
  `stat-card`, `stat-icon`, `stat-value`, `stat-label`;
  `empty-state`; `spinner` (+ size classes); `skeleton`;
  `kanban-column`, `kanban-card`; `page-enter` (entrance animation).
- **Status/priority badge colors (consistent app-wide):**
  pending=amber, in-progress=sky, completed=emerald, cancelled=slate,
  scheduled=teal, checked-in=violet, missed/overdue=rose;
  priority: low=slate, medium=sky, high=amber, emergency=rose.
- Empty lists: `<div class="empty-state"> …icon, message, CTA… </div>`.
- Tables of data on mobile: wrap in `table-wrap` (scrolls horizontally).
- Money: `<%= (clinic && clinic.currency) || 'USD' %> <%= Number(x || 0).toFixed(2) %>`.

## Client-side libraries (self-hosted — never use a CDN)

- Chart.js: `<script src="/vendor/chartjs/chart.umd.js"></script>`
- FullCalendar v6: `<script src="/vendor/fullcalendar/index.global.min.js"></script>`
- SortableJS: `<script src="/vendor/sortablejs/Sortable.min.js"></script>`

Page-specific JS goes in an inline `<script>` at the end of the view (CSP
allows inline scripts). Charts must be dark-mode aware:

```js
const dark = document.documentElement.classList.contains('dark');
const gridColor = dark ? 'rgba(148,163,184,.15)' : 'rgba(100,116,139,.15)';
const textColor = dark ? '#94a3b8' : '#64748b';
// Recommended palette: teal #0d9488, sky #0284c7, amber #d97706, rose #e11d48,
// violet #7c3aed, emerald #059669. Re-render on document 'themechange' event.
```

`showToast(text, 'success'|'error'|'info')` is available globally for JS flows.

## Data models (all exist in `models/` — do not modify)

Soft delete: Patient, Appointment, Task, InventoryItem, Prescription,
TreatmentRecord have `isDeleted/deletedAt/deletedBy`; all `find`/`count`
queries auto-exclude deleted docs. Delete via `doc.softDelete(req.user._id)`.
All models have `timestamps: true` (`createdAt`, `updatedAt`).

- **User**: username (unique, lowercase), password (bcrypt hash), name, email,
  phone, role ∈ admin|dentist|receptionist|assistant (legacy docs default to
  admin), specialization, avatar (data URI), bio, isActive, isVerified,
  emailVerifyToken/Expires, resetPasswordToken/Expires, lastLoginAt,
  preferences { theme ('light'|'dark'|'system'), language, emailNotifications,
  inAppNotifications }. Virtual `displayName`.
- **Patient**: patientId (auto "PT-000001" on save), fullName*, photo, gender,
  dateOfBirth, phone*, email, address, bloodGroup, medicalHistory, allergies,
  insurance { provider, policyNumber, notes }, emergencyContact { name, phone,
  relation }, notes, documents[] { kind ∈ document|xray|prescription|lab-report|
  medical-record|invoice, label, mimeType, data (data URI), uploadedBy,
  timestamps }, registeredBy. Virtual `age`. Text index on
  fullName/phone/email/patientId.
- **Appointment**: patient* (ref Patient), dentist* (ref User), treatment*,
  start* (Date), end, room, status ∈ scheduled|checked-in|completed|cancelled|
  missed, priority ∈ low|medium|high|emergency, notes, cost, reminderSent,
  checkedInAt, createdBy. Exports `APPOINTMENT_STATUSES`, `PRIORITIES`.
- **Task**: title*, description, patientName/doctorName/dateTime (legacy,
  keep rendering them as fallback), patient (ref), assignedDentist (ref User),
  assignedAssistant (ref User), category ∈ cleaning|extraction|root-canal|
  implant|orthodontics|surgery|follow-up|emergency|general, status ∈ pending|
  in-progress|completed|cancelled, priority ∈ low|medium|high|emergency,
  dueDate, completedAt (auto-set on status change to completed), estimated/
  actualDuration (min), order (kanban ordering), cost, notes, photo (legacy),
  attachments[] { label, mimeType, data, uploadedBy }, createdBy. Virtuals
  `isOverdue`, `effectiveDueDate` (dueDate||dateTime). Exports
  `TASK_CATEGORIES`, `TASK_STATUSES`, `TASK_PRIORITIES`. "Overdue" is a
  derived state — filter with `{ dueDate: { $lt: new Date() }, status: { $in: ['pending','in-progress'] } }`.
- **Notification**: user*, type ∈ appointment-new|appointment-reminder|
  appointment-cancelled|task-assigned|task-overdue|task-completed|
  patient-followup|inventory-low|system, title*, message, link, isRead, readAt.
- **ActivityLog**: user, action* (dot notation e.g. 'task.created'),
  entityType, entityId, description, ip.
- **InventoryItem**: name*, sku, category ∈ consumables|instruments|medicine|
  equipment|other, quantity, unit, minQuantity, unitCost, supplier { name,
  phone, email }, expiryDate, notes, lastRestockedAt. Virtuals `isLowStock`,
  `isExpired`. Exports `INVENTORY_CATEGORIES`.
- **Prescription**: prescriptionNumber (auto "RX-000001"), patient*, dentist*,
  date, diagnosis, medicines[]* { name*, dosage, frequency, duration,
  instructions }, notes.
- **TreatmentRecord** (one clinical visit): invoiceNumber (auto "INV-000001"),
  patient*, dentist*, appointment (ref), prescription (ref), visitDate,
  diagnosis, treatment*, medication, notes, cost, durationMinutes,
  attachments[] { kind ∈ image|xray|other, label, mimeType, data }.
- **Setting** (singleton): `await Setting.get()` → clinicName, tagline, logo,
  address, phone, email, website, currency, workingHours[] { day, open, close,
  closed }, holidays[] { date, label }. After saving changes call
  `req.app.get('refreshClinicCache')()`.
- **Counter**: `Counter.next(name, prefix)` — used internally by models.

Auto-ID note: create documents with `Model.create()` / `doc.save()` (pre-save
hooks assign patientId/prescriptionNumber/invoiceNumber). Updates may use
`findByIdAndUpdate(..., { runValidators: true })`.

## Insights service (`services/insightsService.js`)

- `patientSummary(patientId)` → string paragraph (or null)
- `overduePatients(days=180, limit=20)` → [{ patient, lastVisit }]
- `suggestedFollowUps(limit=10)` → [{ title, patient, dentist, basedOn, visitDate, dueDate }]
- `treatmentSummary(record)` → string

## Security notes

- Never interpolate user input into HTML unescaped — use `<%= %>` (escaped),
  reserve `<%- %>` for partials/known-safe HTML.
- Cast/whitelist query params used in filters; ignore unknown values.
- Check ownership where the spec says so (e.g. assistants only update their
  own tasks' progress).
- Escape user-supplied strings before embedding into regex:
  `q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')`.
- When embedding server data into inline `<script>` blocks, always use
  `<%- JSON.stringify(data).replace(/</g, '\\u003c') %>`.
