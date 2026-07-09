/**
 * Central Role-Based Access Control definitions.
 *
 * Every role's capabilities live here so route protection stays declarative:
 * routes use authorize(...PERMISSIONS.managePatients) instead of hard-coding
 * role name arrays throughout the codebase.
 */

const ROLES = Object.freeze({
  ADMIN: 'admin',
  DENTIST: 'dentist',
  RECEPTIONIST: 'receptionist',
  ASSISTANT: 'assistant',
});

const ALL_ROLES = Object.values(ROLES);

// Which roles may perform each capability. Admin is implicitly allowed
// everywhere by the authorize middleware, but is listed for clarity.
const PERMISSIONS = Object.freeze({
  manageUsers: [ROLES.ADMIN],
  viewAnalytics: [ROLES.ADMIN],
  generateReports: [ROLES.ADMIN],
  assignTasks: [ROLES.ADMIN, ROLES.DENTIST],

  registerPatients: [ROLES.ADMIN, ROLES.RECEPTIONIST],
  viewPatients: ALL_ROLES,
  editPatients: [ROLES.ADMIN, ROLES.RECEPTIONIST, ROLES.DENTIST],
  deletePatients: [ROLES.ADMIN],

  scheduleAppointments: [ROLES.ADMIN, ROLES.RECEPTIONIST],
  checkInPatients: [ROLES.ADMIN, ROLES.RECEPTIONIST],
  viewAppointments: ALL_ROLES,

  updateTreatmentNotes: [ROLES.ADMIN, ROLES.DENTIST],
  createPrescriptions: [ROLES.ADMIN, ROLES.DENTIST],
  viewPrescriptions: ALL_ROLES,

  viewTasks: ALL_ROLES,
  manageTasks: [ROLES.ADMIN, ROLES.DENTIST, ROLES.RECEPTIONIST],
  updateTaskProgress: ALL_ROLES,

  manageInventory: [ROLES.ADMIN, ROLES.ASSISTANT, ROLES.RECEPTIONIST],
  viewInventory: ALL_ROLES,

  manageSettings: [ROLES.ADMIN],
  viewActivityLogs: [ROLES.ADMIN],
});

const ROLE_LABELS = Object.freeze({
  admin: 'Administrator',
  dentist: 'Dentist',
  receptionist: 'Receptionist',
  assistant: 'Dental Assistant',
});

module.exports = { ROLES, ALL_ROLES, PERMISSIONS, ROLE_LABELS };
