# Dental Clinic Management System

A full-featured clinic management platform for dental practices — patients,
appointments, tasks, prescriptions, inventory, reporting and analytics — built
with **Node.js, Express, MongoDB (Mongoose), EJS and TailwindCSS**.

Grown from a task manager into a complete clinic system: server-rendered MVC
with a modern admin-dashboard UI (sidebar + topbar, dark mode, charts, drag &
drop), role-based access control, and a JSON REST API with JWT support.

---

## Features

**Clinical operations**
- **Patients** — full records (demographics, medical history, allergies,
  insurance, emergency contact), photo, searchable/filterable directory,
  profile page with tabbed treatment history, documents & X-ray uploads
- **Appointments** — scheduling with dentist/room/priority, list + FullCalendar
  views (month/week/day/list), drag-and-drop rescheduling, check-in → complete
  → cancelled/missed lifecycle, email confirmations and reminders
- **Tasks** — categories (cleaning, extraction, root canal, implant…),
  priorities, due dates, dentist/assistant assignment, durations, quick status
  actions, print-friendly report, and a Trello-style **kanban board** with
  drag & drop
- **Prescriptions** — multi-medicine prescriptions with dosage/frequency/
  duration, branded **PDF output** with clinic logo and signature line
- **Treatment history** — per-visit records (diagnosis, treatment, medication,
  notes, attachments, cost) with auto-generated invoice numbers
- **Inventory** — stock levels, restock/deduct actions, low-stock alerts,
  suppliers, expiry tracking

**Management & insight**
- **Dashboard** — stat cards (today's appointments, open/overdue tasks,
  patients, revenue, low stock), Chart.js charts, recent activity/patients/
  tasks, upcoming appointments, role-aware quick actions
- **Analytics** — patient growth, appointment trends, revenue by month,
  task completion by category, dentist performance, month-over-month deltas,
  average treatment time
- **Reports** — task / appointment / patient / inventory / revenue / dentist
  performance reports for any period, exported as **PDF, Excel (.xlsx), CSV**
  or a print-friendly page
- **Smart insights** — rule-based patient summaries, overdue-patient detection
  and follow-up task suggestions (deliberately no external AI API: patient
  data never leaves your infrastructure)
- **Notifications** — in-app notification center with unread badge, plus
  emails for confirmations, reminders, password resets and verification
- **Activity log** — audit trail of every action, rendered as a timeline
- **Global search** — instant, permission-aware search across patients, tasks,
  appointments, staff, inventory and prescriptions from the top bar

**Platform**
- **RBAC** — Admin, Dentist, Receptionist, Dental Assistant with per-capability
  permissions (`config/roles.js`), enforced on every route
- **Auth** — login/register, remember me (30 days), forgot/reset password,
  email verification, show/hide password + strength meter, profile & avatar,
  change password, JWT tokens for API clients (`POST /auth/token`)
- **Security** — Helmet CSP (all JS self-hosted), CSRF protection, rate
  limiting, bcrypt (cost 12), Mongo query sanitization, session timeouts,
  soft-deletes for clinical records, account deactivation
- **UI** — responsive admin layout, full **dark mode** (persisted per user),
  reusable design system (cards, badges, tables, toasts, modals, skeletons),
  accessible (skip links, ARIA labels, keyboard-friendly), reduced-motion aware
- **Settings** — profile, security, preferences, and clinic settings (name,
  logo, working hours, holidays, currency) that flow through the whole app
- **Public landing page** — hero, services, doctors, testimonials, hours

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Backend | Node.js, Express 4 |
| Database | MongoDB with Mongoose 8 (indexes, virtuals, soft-delete plugin) |
| Views | EJS + express-ejs-layouts (server-rendered MVC) |
| Styling | TailwindCSS 3 (CLI build, `darkMode: 'class'`) |
| Auth | Passport (local) + sessions in Mongo, JWT for the API |
| Charts / UI libs | Chart.js, FullCalendar, SortableJS — all self-hosted from `node_modules` |
| Exports | PDFKit (PDF), ExcelJS (XLSX), CSV |
| Email | Nodemailer (logs to console when SMTP is not configured) |
| Security | helmet, express-rate-limit, express-mongo-sanitize, custom CSRF |

---

## Getting Started

```bash
# 1. Install dependencies (also builds Tailwind CSS)
npm install

# 2. Configure environment
cp .env.example .env   # then fill in MONGO_URI, SESSION_SECRET, JWT_SECRET…

# 3. (Optional) load rich demo data — staff, patients, a year of history
npm run seed           # add --fresh to wipe and reseed:  npm run seed -- --fresh

# 4. Run
npm run dev            # development (nodemon)
npm start              # production
```

Open `http://localhost:3000`. The **first registered account becomes the
Administrator**; everyone after that starts as a Receptionist until an admin
assigns their role under **Users**.

With seeded data you can log in as (password `Password123!`):
`admin.demo`, `dentist.sarah`, `dentist.omar`, `reception.mia`,
`assistant.leo`, `assistant.nina`.

### Environment variables

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port (default 3000) |
| `MONGO_URI` | MongoDB connection string |
| `SESSION_SECRET` | Session cookie signing secret |
| `JWT_SECRET` | API token signing secret (falls back to `SESSION_SECRET`) |
| `APP_URL` | Public base URL used in email links |
| `SMTP_HOST/PORT/USER/PASS/FROM` | Outbound email; when unset, emails are logged to the console |
| `NODE_ENV` | `production` enables secure cookies & trust proxy |

---

## Roles & Permissions

| Capability | Admin | Dentist | Receptionist | Assistant |
| --- | :-: | :-: | :-: | :-: |
| Dashboard | ✅ | ✅ (own schedule) | ✅ | ✅ (own tasks) |
| Register / edit patients | ✅ | edit | ✅ | view |
| Schedule / check-in appointments | ✅ | view own | ✅ | view |
| Treatment notes & prescriptions | ✅ | ✅ | view | view |
| Create / assign tasks | ✅ | ✅ | ✅ | update own |
| Inventory | ✅ | view | ✅ | ✅ |
| Reports & analytics | ✅ | — | — | — |
| Users, clinic settings, activity log | ✅ | — | — | — |

Permission definitions live in [`config/roles.js`](config/roles.js) and are
enforced by [`middleware/authorize.js`](middleware/authorize.js).

---

## JSON API

Session-authenticated pages use the API transparently; external clients
authenticate with a Bearer token:

```bash
# Get a token (12h expiry)
curl -X POST http://localhost:3000/auth/token \
  -H 'Content-Type: application/json' \
  -d '{"username":"admin.demo","password":"Password123!"}'

# Use it
curl http://localhost:3000/api/tasks -H "Authorization: Bearer <token>"
```

Endpoints: `GET/POST /api/tasks`, `GET/PUT/DELETE /api/tasks/:id`,
`POST /api/tasks/reorder` (kanban), `GET /api/search?q=`,
`GET /api/notifications`.

---

## Project Structure

```
app.js                  # wiring: security, sessions, locals, routes
config/                 # db, passport, roles/permissions
models/                 # Mongoose schemas (+ plugins/softDelete)
controllers/            # one controller per module
routes/                 # thin routers with authorize() guards
middleware/             # authorize, csrf, uploads, api auth, errors
services/               # email, notifications, activity log, insights, reports
utils/                  # dates, pagination, data-URI helpers
views/
  layouts/              # app shell (sidebar/topbar) + auth layout
  partials/             # icon set, sidebar, topbar, flash, pagination
  <module>/             # EJS pages per module
public/                 # compiled CSS, client JS
scripts/seed.js         # demo data seeder
docs/ARCHITECTURE.md    # conventions, design system, model catalogue
```

More detail in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## Development Notes

- **CSS**: edit `public/css/input.css`, then `npm run build:css` (or
  `npm run watch:css` during development). The compiled file is
  `public/css/tailwind.css`.
- **File storage**: uploads are stored as base64 data URIs on their documents
  — zero external storage dependencies. Swap in S3/GridFS behind
  `utils/datauri.js` if your volumes grow.
- **Verification**: `node --check` all JS and compile every EJS template
  before committing (see `docs/ARCHITECTURE.md` for the one-liner).
