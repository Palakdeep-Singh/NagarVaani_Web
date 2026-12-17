/**
 * complaintMap.js
 * Maps raw `complaints` rows (national, snake_case, free-text categories) onto the
 * shape the CM / DM / Nodal dashboards use, and back again.
 */

export const DASH_DEPARTMENTS = {
  'Civic Infrastructure': 'PWD & Infrastructure',
  'Water & Sewage': 'Delhi Jal Board',
  'Electricity & Power': 'Power Department',
  'Public Health': 'Health & Family Welfare',
  'Education & Schools': 'Education Department',
  'Law & Policing': 'Delhi Police',
  'Transport & Roads': 'Transport Department',
  'Social Welfare': 'Social Welfare Department',
};

// DB category (lower-case) → dashboard category
const CATEGORY_MAP = {
  'drainage': 'Civic Infrastructure',
  'garbage collection': 'Civic Infrastructure',
  'street light': 'Civic Infrastructure',
  'water supply': 'Water & Sewage',
  'water & sanitation': 'Water & Sewage',
  'power & energy': 'Electricity & Power',
  'electricity': 'Electricity & Power',
  'road repair': 'Transport & Roads',
  'ration card': 'Social Welfare',
  'scheme benefits': 'Social Welfare',
  'pension delay': 'Social Welfare',
  'document issue': 'Social Welfare',
  'health': 'Public Health',
  'hospital': 'Public Health',
  'education': 'Education & Schools',
  'school': 'Education & Schools',
  'police': 'Law & Policing',
};

export const mapCategory = (c = '') => CATEGORY_MAP[String(c).trim().toLowerCase()] || 'Civic Infrastructure';

/** All DB categories (lower-case) that belong to a dashboard department name. */
export const dbCategoriesForDepartment = (dept) =>
  Object.entries(CATEGORY_MAP)
    .filter(([, dash]) => DASH_DEPARTMENTS[dash] === dept)
    .map(([db]) => db);

const STATUS_TO_DASH = {
  pending: 'Pending', open: 'Pending',
  in_progress: 'Active', district_assigned: 'Active', assigned: 'Active',
  resolved: 'Resolved', closed: 'Resolved',
  escalated: 'Escalated', state_escalated: 'Escalated', central_escalated: 'Escalated',
};
export const mapStatus = (s = '') => STATUS_TO_DASH[String(s).toLowerCase()] || 'Pending';

export const DASH_TO_DB_STATUS = {
  Pending: 'pending',
  Active: 'in_progress',
  Resolved: 'resolved',
  Escalated: 'state_escalated',
};

export const mapPriority = (p = '') => {
  const v = String(p).toLowerCase();
  if (['urgent', 'emergency', 'critical'].includes(v)) return 'Emergency';
  if (v === 'high') return 'High';
  if (v === 'low') return 'Low';
  return 'Medium';
};

export const titleCase = (s = '') =>
  String(s).toLowerCase().replace(/\b\w/g, (m) => m.toUpperCase()).trim();

const day = (iso) => (iso ? String(iso).slice(0, 10) : '');

/** Build the dashboard Complaint object from a DB row (+ optional citizen + timeline rows). */
export function toDashboardComplaint(row, user = null, timelineRows = null) {
  const category = mapCategory(row.category);
  const timeline = [];
  if (timelineRows && timelineRows.length) {
    timelineRows
      .slice()
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
      .forEach((t) =>
        timeline.push({
          date: day(t.created_at),
          action: t.message || t.action || 'Update',
          actor: t.actor || t.actor_role || 'System',
          notes: t.message && t.action ? undefined : undefined,
        })
      );
  } else {
    timeline.push({ date: day(row.filed_at || row.created_at), action: 'Grievance Registered', actor: 'Citizen Portal' });
    if (row.assigned_to) timeline.push({ date: day(row.updated_at), action: `Assigned to ${row.assigned_to}`, actor: 'Router' });
    if (row.resolved_at) timeline.push({ date: day(row.resolved_at), action: 'Grievance Resolved', actor: 'Department Staff', notes: row.admin_notes || undefined });
  }

  return {
    id: row.ticket_no || row.id,
    dbId: row.id,
    title: row.title || '(untitled)',
    category,
    dbCategory: row.category,
    description: row.description || '',
    status: mapStatus(row.status),
    priority: mapPriority(row.priority),
    district: titleCase(row.district) || 'Unassigned',
    state: titleCase(row.state) || '',
    department: DASH_DEPARTMENTS[category],
    citizenName: user?.full_name || 'Citizen',
    citizenPhone: user?.phone || '',
    dateFiled: day(row.filed_at || row.created_at),
    dueAt: row.due_at || null,
    resolvedAt: row.resolved_at || null,
    location: row.location || '',
    ward: row.ward || undefined,
    timeline,
  };
}

/** Rooms a complaint should be broadcast to so every in-scope dashboard sees it. */
export const roomsForComplaint = (c) => [
  'central',
  `district:${String(c.district || '').toLowerCase()}`,
  `state:${String(c.state || '').toLowerCase()}`,
  `dept:${c.department}`,
];
