/**
 * Demo data seeder — populates the database with realistic clinic data so the
 * dashboard, analytics, calendar and kanban board have something to show.
 *
 *   npm run seed            # add demo data (skips if demo users already exist)
 *   npm run seed -- --fresh # wipe ALL collections first, then seed
 *
 * Demo logins (password for all: Password123!):
 *   admin.demo / dentist.sarah / dentist.omar / reception.mia / assistant.leo
 */
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const User = require('../models/User');
const Patient = require('../models/Patient');
const Appointment = require('../models/Appointment');
const Task = require('../models/Task');
const TreatmentRecord = require('../models/TreatmentRecord');
const Prescription = require('../models/Prescription');
const InventoryItem = require('../models/InventoryItem');
const Notification = require('../models/Notification');
const ActivityLog = require('../models/ActivityLog');
const Counter = require('../models/Counter');
const Setting = require('../models/Setting');

const PASSWORD = 'Password123!';
const daysFromNow = (d, h = 9, m = 0) => {
  const x = new Date();
  x.setDate(x.getDate() + d);
  x.setHours(h, m, 0, 0);
  return x;
};
const pick = (arr, i) => arr[((i % arr.length) + arr.length) % arr.length]; // safe for negative i

async function main() {
  if (process.env.NODE_ENV === 'production') {
    console.error('Refusing to seed a production database.');
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGO_URI);
  console.log('Connected to MongoDB');

  if (process.argv.includes('--fresh')) {
    console.log('Wiping collections…');
    await Promise.all(
      [User, Patient, Appointment, Task, TreatmentRecord, Prescription, InventoryItem, Notification, ActivityLog, Counter].map((M) =>
        M.deleteMany({})
      )
    );
  } else if (await User.findOne({ username: 'admin.demo' })) {
    console.log('Demo data already present (admin.demo exists). Use --fresh to reseed.');
    return mongoose.disconnect();
  }

  const hash = await bcrypt.hash(PASSWORD, 12);

  // ----- Staff -----
  const [admin, drSarah, drOmar, reception, leo, nina] = await User.create([
    { username: 'admin.demo', password: hash, name: 'Alex Morgan', email: 'admin@demo.clinic', role: 'admin', isVerified: true },
    { username: 'dentist.sarah', password: hash, name: 'Sarah Bennett', email: 'sarah@demo.clinic', role: 'dentist', specialization: 'General & Cosmetic Dentistry', isVerified: true },
    { username: 'dentist.omar', password: hash, name: 'Omar Farouk', email: 'omar@demo.clinic', role: 'dentist', specialization: 'Orthodontics', isVerified: true },
    { username: 'reception.mia', password: hash, name: 'Mia Torres', email: 'mia@demo.clinic', role: 'receptionist', isVerified: true },
    { username: 'assistant.leo', password: hash, name: 'Leo Park', email: 'leo@demo.clinic', role: 'assistant', isVerified: true },
    { username: 'assistant.nina', password: hash, name: 'Nina Kovács', email: 'nina@demo.clinic', role: 'assistant', isVerified: true },
  ]);
  const dentists = [drSarah, drOmar];
  console.log('Created 6 staff accounts');

  // ----- Clinic settings -----
  const settings = await Setting.get();
  if (!settings.address) {
    settings.address = '124 Harbor Street, Suite 5';
    settings.phone = '+1 (555) 010-2030';
    settings.email = 'hello@brightsmile.clinic';
    await settings.save();
  }

  // ----- Patients -----
  const patientData = [
    ['Emma Wilson', 'female', '1991-04-12', 'A+', 'Penicillin'],
    ['James Carter', 'male', '1984-09-03', 'O+', ''],
    ['Sophia Nguyen', 'female', '2001-01-25', 'B+', 'Latex'],
    ['Liam Johnson', 'male', '1978-06-17', 'AB+', ''],
    ['Olivia Brown', 'female', '1995-11-30', 'O-', ''],
    ['Noah Davis', 'male', '2012-03-08', 'A-', ''],
    ['Ava Martinez', 'female', '1989-07-21', 'B-', 'Ibuprofen'],
    ['William Garcia', 'male', '1969-12-02', 'O+', ''],
    ['Isabella Lopez', 'female', '2005-05-14', 'A+', ''],
    ['Ethan Clark', 'male', '1998-08-27', 'AB-', ''],
    ['Mila Haddad', 'female', '1993-02-09', 'O+', ''],
    ['Sayed Abid Hasam', 'male', '1996-10-19', 'B+', ''],
  ];
  const patients = await Patient.create(
    patientData.map(([fullName, gender, dob, bloodGroup, allergies], i) => ({
      fullName,
      gender,
      dateOfBirth: new Date(dob),
      phone: `+1 (555) 20${i}-${1000 + i * 37}`,
      email: `${fullName.toLowerCase().replace(/[^a-z]+/g, '.')}@example.com`,
      address: `${100 + i * 12} Maple Avenue`,
      bloodGroup,
      allergies,
      medicalHistory: i % 4 === 0 ? 'Hypertension, controlled with medication.' : '',
      insurance: i % 3 === 0 ? { provider: 'DentaSure Plus', policyNumber: `DS-${40000 + i * 111}` } : {},
      emergencyContact: { name: 'Family contact', phone: `+1 (555) 90${i}-0000`, relation: 'spouse' },
      registeredBy: reception._id,
      // Spread registrations across the past year for the growth chart.
      createdAt: daysFromNow(-Math.floor(30 * (i + 1) * 0.9)),
    }))
  );
  console.log(`Created ${patients.length} patients`);

  // ----- Treatment history (drives revenue + insights) -----
  const treatments = [
    ['Routine cleaning and scaling', 'Plaque buildup', 120, 40],
    ['Composite filling, molar #19', 'Dental caries', 220, 50],
    ['Root canal, tooth #8', 'Irreversible pulpitis', 850, 90],
    ['Tooth extraction, wisdom #32', 'Impacted third molar', 400, 60],
    ['Orthodontic adjustment', 'Ongoing alignment', 150, 30],
    ['Implant placement, #30', 'Missing tooth', 2200, 120],
    ['Teeth whitening session', 'Cosmetic', 300, 45],
  ];
  const records = [];
  for (let m = 11; m >= 0; m--) {
    const visitsThisMonth = 3 + ((m * 7) % 4); // 3–6 visits/month
    for (let v = 0; v < visitsThisMonth; v++) {
      const [treatment, diagnosis, cost, duration] = pick(treatments, m + v);
      const patient = pick(patients, m * 3 + v);
      records.push({
        patient: patient._id,
        dentist: pick(dentists, m + v)._id,
        visitDate: daysFromNow(-(m * 30 + (v * 6) % 27 + 1), 10 + (v % 6)),
        treatment,
        diagnosis,
        medication: /canal|extraction|implant/i.test(treatment) ? 'Amoxicillin 500mg, Ibuprofen 400mg' : '',
        notes: 'Procedure completed without complications.',
        cost,
        durationMinutes: duration,
        createdBy: pick(dentists, m + v)._id,
      });
    }
  }
  // create() sequentially assigns invoice numbers via the Counter
  for (const r of records) await TreatmentRecord.create(r);
  console.log(`Created ${records.length} treatment records`);

  // ----- Appointments: past week + upcoming two weeks -----
  const apptDefs = [];
  for (let d = -6; d <= 14; d++) {
    const perDay = d === 0 ? 4 : 1 + (Math.abs(d * 13) % 3); // busier today
    for (let s = 0; s < perDay; s++) {
      const start = daysFromNow(d, 9 + s * 2, (d + s) % 2 ? 30 : 0);
      const status = d < 0 ? (s % 5 === 4 ? 'missed' : s % 4 === 3 ? 'cancelled' : 'completed') : 'scheduled';
      apptDefs.push({
        patient: pick(patients, d + s + 20)._id,
        dentist: pick(dentists, d + s)._id,
        treatment: pick(treatments, d + s * 2)[0].split(',')[0],
        start,
        end: new Date(start.getTime() + 45 * 60000),
        room: `Room ${1 + ((d + s) % 3)}`,
        status,
        priority: s === 0 && d === 0 ? 'high' : 'medium',
        cost: pick(treatments, d + s * 2)[2],
        createdBy: reception._id,
      });
    }
  }
  await Appointment.create(apptDefs);
  console.log(`Created ${apptDefs.length} appointments`);

  // ----- Tasks (all statuses; some overdue) -----
  const taskDefs = [
    ['Sterilize surgical instruments', 'general', 'high', 'in-progress', leo, null, -1],
    ['Prepare room 2 for implant surgery', 'implant', 'high', 'pending', leo, drSarah, 0],
    ['Order composite filling material', 'general', 'medium', 'pending', nina, null, 1],
    ['Follow up with Emma Wilson post-extraction', 'follow-up', 'medium', 'pending', null, drSarah, -2],
    ['Root canal — second session for James Carter', 'root-canal', 'high', 'pending', nina, drSarah, 2],
    ['Update X-ray archive labels', 'general', 'low', 'completed', leo, null, -3],
    ['Orthodontic wire adjustment — Sophia Nguyen', 'orthodontics', 'medium', 'in-progress', null, drOmar, 1],
    ['Emergency slot — severe toothache walk-in', 'emergency', 'emergency', 'completed', nina, drOmar, -1],
    ['Deep cleaning — William Garcia', 'cleaning', 'medium', 'pending', leo, drSarah, 3],
    ['Cancelled: whitening consult (patient reschedule)', 'general', 'low', 'cancelled', null, drOmar, -4],
    ['Post-op check — implant #30', 'surgery', 'high', 'pending', nina, drSarah, 5],
    ['Restock gloves in treatment rooms', 'general', 'low', 'completed', leo, null, -2],
  ];
  await Promise.all(
    taskDefs.map(([title, category, priority, status, assistant, dentist, dueInDays], i) => {
      const patient = pick(patients, i * 2);
      return Task.create({
        title,
        description: `Auto-generated demo task: ${title.toLowerCase()}.`,
        category,
        priority,
        status,
        dueDate: daysFromNow(dueInDays, 12),
        estimatedDuration: 30 + (i % 4) * 15,
        actualDuration: status === 'completed' ? 25 + (i % 5) * 15 : undefined,
        patient: i % 3 !== 2 ? patient._id : null,
        patientName: i % 3 !== 2 ? patient.fullName : '',
        assignedDentist: dentist ? dentist._id : null,
        doctorName: dentist ? dentist.name : '',
        assignedAssistant: assistant ? assistant._id : null,
        order: i,
        cost: 0,
        createdBy: admin._id,
        completedAt: status === 'completed' ? daysFromNow(dueInDays, 15) : undefined,
      });
    })
  );
  console.log(`Created ${taskDefs.length} tasks`);

  // ----- Prescriptions -----
  for (let i = 0; i < 5; i++) {
    await Prescription.create({
      patient: pick(patients, i * 3)._id,
      dentist: pick(dentists, i)._id,
      date: daysFromNow(-i * 9),
      diagnosis: pick(treatments, i)[1],
      medicines: [
        { name: 'Amoxicillin', dosage: '500 mg', frequency: '3× daily', duration: '7 days', instructions: 'After meals' },
        { name: 'Ibuprofen', dosage: '400 mg', frequency: 'As needed (max 3× daily)', duration: '5 days', instructions: 'With food' },
      ],
      notes: 'Return immediately if swelling or fever develops.',
    });
  }
  console.log('Created 5 prescriptions');

  // ----- Inventory -----
  await InventoryItem.create([
    { name: 'Nitrile gloves (M)', category: 'consumables', quantity: 4, unit: 'boxes', minQuantity: 10, unitCost: 8.5, supplier: { name: 'MedSupply Co.', phone: '+1 (555) 444-1000' } },
    { name: 'Surgical masks', category: 'consumables', quantity: 32, unit: 'boxes', minQuantity: 8, unitCost: 6.0, supplier: { name: 'MedSupply Co.' } },
    { name: 'Dental needles 27G', category: 'consumables', quantity: 140, unit: 'pcs', minQuantity: 50, unitCost: 0.4, supplier: { name: 'DentaPro Distribution' } },
    { name: 'Lidocaine 2% cartridges', category: 'medicine', quantity: 18, unit: 'boxes', minQuantity: 6, unitCost: 22.0, expiryDate: daysFromNow(200), supplier: { name: 'PharmaDent' } },
    { name: 'Composite resin A2', category: 'medicine', quantity: 5, unit: 'syringes', minQuantity: 6, unitCost: 34.0, expiryDate: daysFromNow(320), supplier: { name: 'PharmaDent' } },
    { name: 'Dental mirrors #5', category: 'instruments', quantity: 25, unit: 'pcs', minQuantity: 10, unitCost: 3.2, supplier: { name: 'DentaPro Distribution' } },
    { name: 'Ultrasonic scaler tips', category: 'instruments', quantity: 9, unit: 'pcs', minQuantity: 4, unitCost: 18.0, supplier: { name: 'DentaPro Distribution' } },
    { name: 'Fluoride varnish', category: 'medicine', quantity: 2, unit: 'tubes', minQuantity: 5, unitCost: 12.5, expiryDate: daysFromNow(-10), supplier: { name: 'PharmaDent' } },
  ]);
  console.log('Created 8 inventory items');

  // ----- A few notifications so the bell has content -----
  await Notification.create([
    { user: admin._id, type: 'inventory-low', title: 'Low stock alert', message: 'Nitrile gloves (M): 4 boxes left (minimum 10)', link: '/inventory?stock=low' },
    { user: admin._id, type: 'system', title: 'Welcome to your upgraded clinic system', message: 'Explore the dashboard, kanban board and analytics.', link: '/dashboard' },
    { user: drSarah._id, type: 'task-assigned', title: 'New task assigned to you', message: 'Root canal — second session for James Carter', link: '/tasks' },
  ]);

  console.log('\nSeed complete. Demo logins (password: %s):', PASSWORD);
  console.log('  admin.demo (Admin) · dentist.sarah · dentist.omar · reception.mia · assistant.leo · assistant.nina');
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
