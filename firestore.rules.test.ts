/**
 * Payload-First Security Rule Specification Tests for Smart Timetable
 * Verifies the "Dirty Dozen" attack vectors against firestore.rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  actor: { uid: string; email: string; email_verified: boolean };
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Role Escalation on Create',
    operation: 'create',
    path: '/users/student1',
    actor: { uid: 'student1', email: 's1@school.edu.vn', email_verified: true },
    payload: { uid: 'student1', role: 'admin', displayName: 'Fake Admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Role Escalation on Update',
    operation: 'update',
    path: '/users/student1',
    actor: { uid: 'student1', email: 's1@school.edu.vn', email_verified: true },
    payload: { role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow Field Injection',
    operation: 'create',
    path: '/users/teacher1/entries/entry1',
    actor: { uid: 'teacher1', email: 't1@school.edu.vn', email_verified: true },
    payload: { ownerId: 'teacher1', title: 'Toán', isVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-User PII Read',
    operation: 'get',
    path: '/users/teacher2',
    actor: { uid: 'student1', email: 's1@school.edu.vn', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Cross-User Timetable List',
    operation: 'list',
    path: '/users/teacher2/entries',
    actor: { uid: 'student1', email: 's1@school.edu.vn', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Identity Spoofing on Entry Create',
    operation: 'create',
    path: '/users/teacher1/entries/entry2',
    actor: { uid: 'teacher1', email: 't1@school.edu.vn', email_verified: true },
    payload: { ownerId: 'teacher2', title: 'Vật lý' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Orphaned Subcollection Write',
    operation: 'create',
    path: '/users/unregisteredUser/entries/entry1',
    actor: { uid: 'unregisteredUser', email: 'u@school.edu.vn', email_verified: true },
    payload: { ownerId: 'unregisteredUser', title: 'Orphan' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'ID Poisoning',
    operation: 'create',
    path: '/users/teacher1/entries/bad$id!space',
    actor: { uid: 'teacher1', email: 't1@school.edu.vn', email_verified: true },
    payload: { ownerId: 'teacher1', title: 'Bad ID' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Resource Exhaustion (Oversized Note)',
    operation: 'update',
    path: '/users/teacher1/entries/entry1',
    actor: { uid: 'teacher1', email: 't1@school.edu.vn', email_verified: true },
    payload: { note: 'A'.repeat(2500) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Array Flood in Reminder Offsets',
    operation: 'update',
    path: '/users/teacher1',
    actor: { uid: 'teacher1', email: 't1@school.edu.vn', email_verified: true },
    payload: {
      reminderSettings: {
        offsetsMinutes: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      },
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Timestamp Forgery',
    operation: 'create',
    path: '/users/teacher1/entries/entry3',
    actor: { uid: 'teacher1', email: 't1@school.edu.vn', email_verified: true },
    payload: { ownerId: 'teacher1', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unverified Admin Email Spoofing',
    operation: 'update',
    path: '/systemConfig/default',
    actor: { uid: 'spoofUid', email: 'pqhacker@gmail.com', email_verified: false },
    payload: { announcement: 'Hacked' },
    expected: 'PERMISSION_DENIED',
  },
];
