import { createClient } from '@supabase/supabase-js';
import { EvaluationResult, TeacherAccount, StudentAccount } from '../types';

export const SUPABASE_URL = 'https://atnoxsootruzjgenxpof.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF0bm94c29vdHJ1empnZW54cG9mIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY1OTM2MTUsImV4cCI6MjEwMjE2OTYxNX0.lteNWRN9AUdzJAsB7vdf8SMP1KPCMpzgU21eOJeQNg8';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// No prefilled teachers - only teachers actually registered in the app will appear
export const DEFAULT_TEACHERS: TeacherAccount[] = [];

const LEGACY_PREFILLED_TEACHER_IDS = new Set([
  'teacher_shirlene',
  'teacher_roberto',
  'teacher_maria'
]);

const TEACHER_REGISTRY_MARKER = '__SYSTEM_TEACHER_REGISTRY__';
const STUDENT_REGISTRY_MARKER = '__SYSTEM_STUDENT_REGISTRY__';
const TEACHER_STUDENTS_GRADE_MARKER = '__TEACHER__';
const REGISTRY_OS_TYPE = 'REGISTRY';

function isRegistryRow(row: any): boolean {
  if (!row) return false;
  return (
    row.task_title === TEACHER_REGISTRY_MARKER ||
    row.task_title === STUDENT_REGISTRY_MARKER ||
    row.os_type === REGISTRY_OS_TYPE ||
    row.grade === TEACHER_STUDENTS_GRADE_MARKER ||
    Boolean(row.details && typeof row.details === 'object' && row.details.registryType) ||
    row.task?.title === TEACHER_REGISTRY_MARKER ||
    row.task?.title === STUDENT_REGISTRY_MARKER
  );
}

// UTF-8 safe base64url helpers for shareable teacher invite links (?t=...)
function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(encoded: string): string {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function buildTeacherInviteUrl(teacher: TeacherAccount): string {
  const payload = {
    i: teacher.id,
    n: teacher.fullName,
    e: teacher.email.trim().toLowerCase(),
    d: teacher.department || 'Computer Systems Servicing / ICT'
  };
  const encoded = toBase64Url(JSON.stringify(payload));
  if (typeof window === 'undefined') return `?t=${encoded}`;
  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  return `${baseUrl}?t=${encoded}`;
}

export function getTeacherFromUrl(): TeacherAccount | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('t');
    if (token) {
      const parsed = JSON.parse(fromBase64Url(token));
      const fullName = String(parsed.n || parsed.fullName || '').trim();
      const email = String(parsed.e || parsed.email || '').trim().toLowerCase();
      if (fullName && email) {
        return {
          id: String(parsed.i || parsed.id || `teacher_link_${email}`),
          fullName,
          email,
          department: String(parsed.d || parsed.department || 'Computer Systems Servicing / ICT'),
          employeeId: '',
          password: '',
          createdAt: new Date().toISOString()
        };
      }
    }

    // Also support plain query params: ?teacher=Ms.+Shirlene&email=shirlene@depedqc.ph
    const plainName = params.get('teacher')?.trim();
    const plainEmail = params.get('email')?.trim().toLowerCase();
    if (plainName) {
      const safeEmail =
        plainEmail || `${plainName.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@depedqc.ph`;
      return {
        id: `teacher_link_${safeEmail}`,
        fullName: plainName,
        email: safeEmail,
        department: params.get('dept')?.trim() || 'Computer Systems Servicing / ICT',
        employeeId: '',
        password: '',
        createdAt: new Date().toISOString()
      };
    }
  } catch {
    // Ignore malformed query params
  }
  return null;
}

async function trySmartInsert(
  tableName: string,
  payload: Record<string, any>,
  fallbackName = 'Anonymous',
  requiredColumns: string[] = []
): Promise<{ success: boolean; error?: string }> {
  let currentPayload = { ...payload };
  let lastErrorMsg = '';
  const requiredSet = new Set(requiredColumns);

  for (let attempt = 0; attempt < 10; attempt++) {
    const { error } = await supabase.from(tableName).insert([currentPayload]);

    if (!error) {
      return { success: true };
    }

    lastErrorMsg = error.message;

    // Handle invalid UUID / integer syntax on id column (e.g., if table id is UUID/BIGINT)
    if (
      /invalid input syntax for type (uuid|bigint|integer|int\d)/i.test(error.message) &&
      currentPayload.id !== undefined &&
      !requiredSet.has('id')
    ) {
      delete currentPayload.id;
      if (Object.keys(currentPayload).length === 0) break;
      continue;
    }

    // Extract missing column name if schema cache missing error or column does not exist error
    const missingMatch =
      error.message.match(/Could not find the '([^']+)' column/i) ||
      error.message.match(/column ["']([^"']+)["'] of relation ["'][^"']+["'] does not exist/i);

    if (missingMatch && missingMatch[1] && currentPayload[missingMatch[1]] !== undefined) {
      const missingCol = missingMatch[1];
      // Never strip a required marker/identifier column — fail cleanly so caller uses next fallback
      if (requiredSet.has(missingCol)) {
        break;
      }
      delete currentPayload[missingCol];
      if (Object.keys(currentPayload).length === 0) break;
      continue;
    }

    // Handle NOT NULL constraint errors automatically
    const nullMatch = error.message.match(/null value in column ["']([^"']+)["']/i);
    if (nullMatch && nullMatch[1]) {
      const nullCol = nullMatch[1];
      let fallbackVal: any = fallbackName;
      if (
        nullCol.includes('time') ||
        nullCol.includes('score') ||
        nullCol.includes('percent') ||
        nullCol.includes('total') ||
        nullCol.includes('count')
      ) {
        fallbackVal = 0;
      } else if (nullCol.includes('pass') || nullCol.includes('is_')) {
        fallbackVal = false;
      }
      currentPayload[nullCol] = fallbackVal;
      continue;
    }

    // Not a recoverable schema mismatch (e.g., table does not exist or RLS violation)
    break;
  }

  return { success: false, error: lastErrorMsg };
}

function mergeTeacherIntoList(list: TeacherAccount[], candidate: TeacherAccount): void {
  if (!candidate.email || LEGACY_PREFILLED_TEACHER_IDS.has(candidate.id)) return;
  const normalizedEmail = candidate.email.trim().toLowerCase();
  const idx = list.findIndex((t) => t.email.trim().toLowerCase() === normalizedEmail);
  if (idx === -1) {
    list.push({ ...candidate, email: normalizedEmail });
  } else {
    // Prefer richer metadata (e.g. password / employeeId / fullName) if existing entry was partial
    const existing = list[idx];
    list[idx] = {
      ...existing,
      id: existing.id || candidate.id,
      fullName: existing.fullName && existing.fullName !== 'DepEd QC Teacher' ? existing.fullName : candidate.fullName,
      department: existing.department || candidate.department,
      employeeId: existing.employeeId || candidate.employeeId,
      password: existing.password || candidate.password,
      createdAt: existing.createdAt || candidate.createdAt
    };
  }
}

async function fetchCloudTeachersOnly(): Promise<{ teachers: TeacherAccount[]; errors: string[] }> {
  const cloudTeachers: TeacherAccount[] = [];
  const errors: string[] = [];

  // Source A: Dedicated `teachers` table
  try {
    const { data, error } = await supabase.from('teachers').select('*');
    if (error) {
      errors.push(`teachers: ${error.message}`);
    } else if (data && data.length > 0) {
      for (const row of data) {
        if (LEGACY_PREFILLED_TEACHER_IDS.has(row.id)) continue;
        const email = (row.email || '').trim().toLowerCase();
        if (!email) continue;
        mergeTeacherIntoList(cloudTeachers, {
          id: String(row.id || `teacher_${email}`),
          fullName: row.full_name || row.name || 'DepEd QC Teacher',
          email,
          department: row.department || 'ICT / CSS',
          employeeId: row.employee_id || '',
          password: row.password || '',
          createdAt: row.created_at || new Date().toISOString()
        });
      }
    }
  } catch (err: any) {
    errors.push(`teachers: ${err?.message || 'network error'}`);
  }

  // Source B: Automatic cloud registry fallback stored in `student_scores` + harvest teachers from existing rows
  try {
    const { data, error } = await supabase
      .from('student_scores')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500);

    if (error) {
      errors.push(`student_scores: ${error.message}`);
    } else if (data && data.length > 0) {
      for (const row of data) {
        if (row.task_title === TEACHER_REGISTRY_MARKER || row.details?.registryType === 'teacher') {
          const embedded = row.details?.teacher;
          const email = (embedded?.email || row.teacher_email || '').trim().toLowerCase();
          const fullName =
            embedded?.fullName || row.teacher_name || row.full_name || row.student_name || row.name || '';
          if (!email && !fullName) continue;
          mergeTeacherIntoList(cloudTeachers, {
            id: String(embedded?.id || row.id || `teacher_${email || fullName}`),
            fullName: fullName || 'DepEd QC Teacher',
            email: email || `${fullName.toLowerCase().replace(/\s+/g, '.')}@depedqc.ph`,
            department: embedded?.department || row.section || 'ICT / CSS',
            employeeId: embedded?.employeeId || '',
            password: embedded?.password || '',
            createdAt: embedded?.createdAt || row.created_at || new Date().toISOString()
          });
        } else if (!isRegistryRow(row)) {
          // Bonus: harvest real teacher names/emails already saved on student submissions
          const sDetail = row.details?.student || {};
          const email = (row.teacher_email || sDetail.teacherEmail || '').trim().toLowerCase();
          const fullName = (row.teacher_name || sDetail.teacherName || '').trim();
          if (email && fullName && fullName !== 'Assigned Teacher') {
            mergeTeacherIntoList(cloudTeachers, {
              id: String(sDetail.teacherId || `teacher_${email}`),
              fullName,
              email,
              department: 'Computer Systems Servicing / ICT',
              employeeId: '',
              password: '',
              createdAt: row.created_at || new Date().toISOString()
            });
          }
        }
      }
    }
  } catch (err: any) {
    errors.push(`student_scores: ${err?.message || 'network error'}`);
  }

  // Source C: Secondary fallback stored in `evaluations`
  try {
    const { data, error } = await supabase
      .from('evaluations')
      .select('*')
      .eq('task_title', TEACHER_REGISTRY_MARKER);

    if (error) {
      errors.push(`evaluations: ${error.message}`);
    } else if (data && data.length > 0) {
      for (const row of data) {
        const email = (row.full_name || '').includes('@') ? row.full_name.trim().toLowerCase() : '';
        const fullName = row.student_name || '';
        if (!email || !fullName) continue;
        mergeTeacherIntoList(cloudTeachers, {
          id: String(row.grade || row.id || `teacher_${email}`),
          fullName,
          email,
          department: row.section || 'ICT / CSS',
          employeeId: '',
          password: '',
          createdAt: row.created_at || new Date().toISOString()
        });
      }
    }
  } catch (err: any) {
    errors.push(`evaluations: ${err?.message || 'network error'}`);
  }

  // Source D: Tertiary fallback stored in `students` table with grade='__TEACHER__'
  try {
    const { data, error } = await supabase
      .from('students')
      .select('*')
      .eq('grade', TEACHER_STUDENTS_GRADE_MARKER);

    if (error) {
      errors.push(`students: ${error.message}`);
    } else if (data && data.length > 0) {
      for (const row of data) {
        const email = (row.full_name || '').includes('@') ? row.full_name.trim().toLowerCase() : '';
        const fullName = (row.name || '').trim();
        if (!email || !fullName) continue;
        mergeTeacherIntoList(cloudTeachers, {
          id: String(row.student_name || row.id || `teacher_${email}`),
          fullName,
          email,
          department: row.section || 'ICT / CSS',
          employeeId: '',
          password: '',
          createdAt: row.created_at || new Date().toISOString()
        });
      }
    }
  } catch (err: any) {
    errors.push(`students: ${err?.message || 'network error'}`);
  }

  return { teachers: cloudTeachers, errors };
}

async function verifyTeacherReadableInCloud(normalizedEmail: string): Promise<boolean> {
  try {
    const { teachers } = await fetchCloudTeachersOnly();
    return teachers.some((t) => t.email.trim().toLowerCase() === normalizedEmail);
  } catch {
    return false;
  }
}

export async function syncTeacherToCloud(
  teacher: TeacherAccount
): Promise<{ synced: boolean; storageTable?: string; error?: string }> {
  const normalizedEmail = teacher.email.trim().toLowerCase();
  if (!normalizedEmail) {
    return { synced: false, error: 'Missing teacher email.' };
  }

  // Avoid duplicate cloud entries if already readable from Supabase
  if (await verifyTeacherReadableInCloud(normalizedEmail)) {
    return { synced: true, storageTable: 'existing' };
  }

  const attemptErrors: string[] = [];

  // 1. Try dedicated `teachers` table first
  const teachersRes = await trySmartInsert(
    'teachers',
    {
      id: teacher.id,
      full_name: teacher.fullName,
      name: teacher.fullName,
      email: normalizedEmail,
      department: teacher.department || 'Computer Systems Servicing / ICT',
      employee_id: teacher.employeeId || '',
      password: teacher.password || 'password123',
      created_at: teacher.createdAt || new Date().toISOString()
    },
    teacher.fullName,
    ['email']
  );

  if (teachersRes.success) {
    if (await verifyTeacherReadableInCloud(normalizedEmail)) {
      return { synced: true, storageTable: 'teachers' };
    }
    attemptErrors.push('teachers: row inserted but anonymous SELECT is blocked by RLS');
  } else if (teachersRes.error) {
    attemptErrors.push(`teachers: ${teachersRes.error}`);
  }

  // 2. Automatic zero-SQL fallback: persist in `student_scores` using system registry marker
  const scoresRegistryRes = await trySmartInsert(
    'student_scores',
    {
      student_name: teacher.fullName,
      full_name: teacher.fullName,
      name: teacher.fullName,
      teacher_name: teacher.fullName,
      teacher_email: normalizedEmail,
      section: teacher.department || 'Computer Systems Servicing / ICT',
      os_type: REGISTRY_OS_TYPE,
      task_title: TEACHER_REGISTRY_MARKER,
      total_earned: 0,
      total_max: 0,
      percentage: 0,
      grade: 'TEACHER',
      passed: true,
      completion_time_seconds: 0,
      details: {
        registryType: 'teacher',
        teacher: {
          ...teacher,
          email: normalizedEmail
        }
      }
    },
    teacher.fullName,
    ['task_title']
  );

  if (scoresRegistryRes.success) {
    if (await verifyTeacherReadableInCloud(normalizedEmail)) {
      return { synced: true, storageTable: 'student_scores' };
    }
    attemptErrors.push('student_scores: row inserted but anonymous SELECT is blocked by RLS');
  } else if (scoresRegistryRes.error) {
    attemptErrors.push(`student_scores: ${scoresRegistryRes.error}`);
  }

  // 3. Secondary fallback: persist in `evaluations` table
  const evalRegistryRes = await trySmartInsert(
    'evaluations',
    {
      student_name: teacher.fullName,
      full_name: normalizedEmail,
      section: teacher.department || 'Computer Systems Servicing / ICT',
      os_type: REGISTRY_OS_TYPE,
      task_title: TEACHER_REGISTRY_MARKER,
      score: 0,
      grade: teacher.id,
      passed: true
    },
    teacher.fullName,
    ['task_title', 'student_name', 'full_name']
  );

  if (evalRegistryRes.success) {
    if (await verifyTeacherReadableInCloud(normalizedEmail)) {
      return { synced: true, storageTable: 'evaluations' };
    }
    attemptErrors.push('evaluations: row inserted but anonymous SELECT is blocked by RLS');
  } else if (evalRegistryRes.error) {
    attemptErrors.push(`evaluations: ${evalRegistryRes.error}`);
  }

  // 4. Tertiary fallback: persist in `students` table
  const studentsRegistryRes = await trySmartInsert(
    'students',
    {
      name: teacher.fullName,
      full_name: normalizedEmail,
      student_name: teacher.id,
      section: teacher.department || 'Computer Systems Servicing / ICT',
      score: 0,
      grade: TEACHER_STUDENTS_GRADE_MARKER
    },
    teacher.fullName,
    ['grade', 'name', 'full_name']
  );

  if (studentsRegistryRes.success) {
    if (await verifyTeacherReadableInCloud(normalizedEmail)) {
      return { synced: true, storageTable: 'students' };
    }
    attemptErrors.push('students: row inserted but anonymous SELECT is blocked by RLS');
  } else if (studentsRegistryRes.error) {
    attemptErrors.push(`students: ${studentsRegistryRes.error}`);
  }

  return {
    synced: false,
    error: attemptErrors[0] || 'Supabase blocked teacher sync (check Row Level Security or run the SQL Setup Script).'
  };
}

export async function ensureTeacherSyncedToCloud(
  teacher?: TeacherAccount
): Promise<{ synced: boolean; storageTable?: string; error?: string }> {
  let primaryResult: { synced: boolean; storageTable?: string; error?: string } = { synced: true };

  if (teacher) {
    primaryResult = await syncTeacherToCloud(teacher);
  }

  // Also quietly sync any other teachers cached locally on this browser
  try {
    const local = localStorage.getItem('depedqc_registered_teachers');
    if (local) {
      const parsed: TeacherAccount[] = JSON.parse(local);
      for (const localTeacher of parsed) {
        if (LEGACY_PREFILLED_TEACHER_IDS.has(localTeacher.id)) continue;
        if (teacher && localTeacher.email.toLowerCase() === teacher.email.toLowerCase()) continue;
        await syncTeacherToCloud(localTeacher);
      }
    }
  } catch {
    // Non-blocking background sync
  }

  return primaryResult;
}

export async function fetchRegisteredTeachers(): Promise<TeacherAccount[]> {
  const teachers: TeacherAccount[] = [];

  // 1. Check URL invite parameter (?t=... or ?teacher=...) first so shared links always work instantly
  const urlTeacher = getTeacherFromUrl();
  if (urlTeacher) {
    mergeTeacherIntoList(teachers, urlTeacher);
  }

  // 2. Fetch from Supabase cloud (dedicated table + automatic fallbacks)
  try {
    const { teachers: cloudTeachers } = await fetchCloudTeachersOnly();
    for (const t of cloudTeachers) {
      mergeTeacherIntoList(teachers, t);
    }
  } catch (err) {
    console.warn('Error fetching cloud teachers:', err);
  }

  // 3. Merge from localStorage cache (filtering out any legacy prefilled teachers)
  try {
    const local = localStorage.getItem('depedqc_registered_teachers');
    if (local) {
      const parsed: TeacherAccount[] = JSON.parse(local);
      const filtered = parsed.filter((t) => !LEGACY_PREFILLED_TEACHER_IDS.has(t.id));
      for (const t of filtered) {
        mergeTeacherIntoList(teachers, t);
      }
    }
  } catch (e) {
    console.warn('Error reading local teachers:', e);
  }

  // Sort alphabetically by teacher full name for clean dropdown display
  teachers.sort((a, b) => a.fullName.localeCompare(b.fullName));

  // Refresh localStorage cache with merged list
  try {
    localStorage.setItem('depedqc_registered_teachers', JSON.stringify(teachers));
  } catch {
    // Ignore storage quota errors
  }

  return teachers;
}

export async function registerTeacherAccount(teacherData: {
  fullName: string;
  email: string;
  department?: string;
  employeeId?: string;
  password?: string;
}): Promise<{
  success: boolean;
  teacher?: TeacherAccount;
  error?: string;
  syncedToCloud?: boolean;
  syncWarning?: string;
}> {
  const email = teacherData.email.trim().toLowerCase();
  if (!email.includes('@')) {
    return { success: false, error: 'Please enter a valid email address.' };
  }

  // Validate DepEd QC or DepEd domain
  const isDepedQC = email.endsWith('@depedqc.ph') || email.includes('depedqc') || email.includes('deped');
  if (!isDepedQC) {
    return {
      success: false,
      error: 'Teacher registration requires an official DepEd QC email address (@depedqc.ph or DepEd domain).'
    };
  }

  const existingTeachers = await fetchRegisteredTeachers();
  if (existingTeachers.some((t) => t.email.toLowerCase() === email)) {
    return {
      success: false,
      error: 'An account with this DepEd QC email address already exists. Please use the Sign In option.'
    };
  }

  const newTeacher: TeacherAccount = {
    id: `teacher_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    fullName: teacherData.fullName.trim(),
    email,
    department: teacherData.department?.trim() || 'Computer Systems Servicing / ICT',
    employeeId: teacherData.employeeId?.trim() || `QC-${Math.floor(10000 + Math.random() * 90000)}`,
    password: teacherData.password || 'password123',
    createdAt: new Date().toISOString()
  };

  // Save to local storage
  try {
    const updated = [...existingTeachers, newTeacher];
    localStorage.setItem('depedqc_registered_teachers', JSON.stringify(updated));
  } catch (e) {
    console.warn('Failed to save teacher to local storage:', e);
  }

  // Sync to Supabase cloud (with verified readback)
  const cloudSync = await syncTeacherToCloud(newTeacher);

  return {
    success: true,
    teacher: newTeacher,
    syncedToCloud: cloudSync.synced,
    syncWarning: cloudSync.synced
      ? undefined
      : `Saved locally, but Supabase sync failed (${cloudSync.error || 'RLS/table setup needed'}). Use "Copy Student Link" or run the SQL Setup Script in your Teacher Dashboard.`
  };
}

function mergeStudentIntoList(list: StudentAccount[], candidate: StudentAccount): void {
  if (!candidate.lrn) return;
  const normalizedLrn = candidate.lrn.trim().toLowerCase();
  if (!list.some((s) => s.lrn.trim().toLowerCase() === normalizedLrn)) {
    list.push(candidate);
  }
}

export async function fetchRegisteredStudents(): Promise<StudentAccount[]> {
  const students: StudentAccount[] = [];

  // 1. Fetch from Supabase dedicated `student_accounts` table
  try {
    const { data, error } = await supabase.from('student_accounts').select('*');
    if (!error && data && data.length > 0) {
      for (const row of data) {
        mergeStudentIntoList(students, {
          id: String(row.id || `student_${Date.now()}`),
          lrn: row.lrn || row.student_id || '',
          firstName: row.first_name || '',
          middleInitial: row.middle_initial || '',
          lastName: row.last_name || '',
          name: row.name || row.full_name || 'Student',
          section: row.section || '',
          teacherId: row.teacher_id || '',
          teacherName: row.teacher_name || '',
          teacherEmail: row.teacher_email || '',
          password: row.password || '',
          createdAt: row.created_at || new Date().toISOString()
        });
      }
    }
  } catch {
    // Graceful fallback if table does not exist
  }

  // 2. Fetch from automatic cloud registry fallback in `student_scores`
  try {
    const { data, error } = await supabase
      .from('student_scores')
      .select('*')
      .eq('task_title', STUDENT_REGISTRY_MARKER);

    if (!error && data && data.length > 0) {
      for (const row of data) {
        const embedded = row.details?.student;
        if (embedded && embedded.lrn) {
          mergeStudentIntoList(students, {
            id: String(embedded.id || row.id || `student_${embedded.lrn}`),
            lrn: embedded.lrn,
            firstName: embedded.firstName || '',
            middleInitial: embedded.middleInitial || '',
            lastName: embedded.lastName || '',
            name: embedded.name || row.student_name || 'Student',
            section: embedded.section || row.section || '',
            teacherId: embedded.teacherId || '',
            teacherName: embedded.teacherName || row.teacher_name || '',
            teacherEmail: embedded.teacherEmail || row.teacher_email || '',
            password: embedded.password || '',
            createdAt: embedded.createdAt || row.created_at || new Date().toISOString()
          });
        }
      }
    }
  } catch {
    // Graceful fallback
  }

  // 3. Merge from localStorage cache
  try {
    const local = localStorage.getItem('depedqc_registered_students');
    if (local) {
      const parsed: StudentAccount[] = JSON.parse(local);
      for (const s of parsed) {
        mergeStudentIntoList(students, s);
      }
    }
  } catch (e) {
    console.warn('Error reading local students:', e);
  }

  return students;
}

export async function registerStudentAccount(studentData: {
  lrn: string;
  firstName: string;
  middleInitial?: string;
  lastName: string;
  section: string;
  teacherId: string;
  teacherName: string;
  teacherEmail: string;
  password: string;
}): Promise<{ success: boolean; student?: StudentAccount; error?: string }> {
  const lrn = studentData.lrn.trim();
  if (!lrn) {
    return { success: false, error: 'Please enter your LRN Number.' };
  }
  if (!studentData.password.trim()) {
    return { success: false, error: 'Please create a password for your student account.' };
  }

  const existingStudents = await fetchRegisteredStudents();
  if (existingStudents.some((s) => s.lrn.toLowerCase() === lrn.toLowerCase())) {
    return {
      success: false,
      error: 'A student account with this LRN Number is already registered. Please use the Sign In option.'
    };
  }

  const mi = (studentData.middleInitial || '').trim()
    ? (studentData.middleInitial || '').trim().endsWith('.')
      ? (studentData.middleInitial || '').trim().toUpperCase()
      : `${(studentData.middleInitial || '').trim().toUpperCase()}.`
    : '';
  const fullName = `${studentData.firstName.trim()} ${mi} ${studentData.lastName.trim()}`.replace(/\s+/g, ' ');

  const newStudent: StudentAccount = {
    id: `student_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    lrn,
    firstName: studentData.firstName.trim(),
    middleInitial: mi,
    lastName: studentData.lastName.trim(),
    name: fullName,
    section: studentData.section.trim(),
    teacherId: studentData.teacherId,
    teacherName: studentData.teacherName,
    teacherEmail: studentData.teacherEmail,
    password: studentData.password,
    createdAt: new Date().toISOString()
  };

  // Save to localStorage
  try {
    const updated = [...existingStudents, newStudent];
    localStorage.setItem('depedqc_registered_students', JSON.stringify(updated));
  } catch (e) {
    console.warn('Failed to save student to local storage:', e);
  }

  // Attempt save to dedicated `student_accounts` table first
  const directInsert = await trySmartInsert(
    'student_accounts',
    {
      id: newStudent.id,
      lrn: newStudent.lrn,
      first_name: newStudent.firstName,
      middle_initial: newStudent.middleInitial,
      last_name: newStudent.lastName,
      name: newStudent.name,
      section: newStudent.section,
      teacher_id: newStudent.teacherId,
      teacher_name: newStudent.teacherName,
      teacher_email: newStudent.teacherEmail,
      password: newStudent.password,
      created_at: newStudent.createdAt
    },
    newStudent.name
  );

  // Automatic fallback to `student_scores` registry so student accounts also work across devices without extra SQL
  if (!directInsert.success) {
    await trySmartInsert(
      'student_scores',
      {
        student_name: newStudent.name,
        full_name: newStudent.name,
        name: newStudent.name,
        student_id: newStudent.lrn,
        teacher_name: newStudent.teacherName,
        teacher_email: newStudent.teacherEmail,
        section: newStudent.section || 'General',
        os_type: REGISTRY_OS_TYPE,
        task_title: STUDENT_REGISTRY_MARKER,
        total_earned: 0,
        total_max: 0,
        percentage: 0,
        grade: 'STUDENT',
        passed: true,
        completion_time_seconds: 0,
        details: {
          registryType: 'student',
          student: newStudent
        }
      },
      newStudent.name
    );
  }

  return { success: true, student: newStudent };
}

export async function loginStudentAccount(
  lrn: string,
  password: string
): Promise<{ success: boolean; student?: StudentAccount; error?: string }> {
  const cleanLrn = lrn.trim();
  if (!cleanLrn) {
    return { success: false, error: 'Please enter your LRN Number.' };
  }
  if (!password) {
    return { success: false, error: 'Please enter your password.' };
  }

  const students = await fetchRegisteredStudents();
  const found = students.find((s) => s.lrn.toLowerCase() === cleanLrn.toLowerCase());
  if (!found) {
    return {
      success: false,
      error: 'No student account found with this LRN Number. Please register your account first.'
    };
  }

  if (found.password !== password) {
    return {
      success: false,
      error: 'Incorrect password. Please check your LRN Number and password.'
    };
  }

  return { success: true, student: found };
}

export const SQL_SETUP_SCRIPT = `-- =========================================================================
-- RUN THIS IN YOUR SUPABASE DASHBOARD -> SQL EDITOR TO FIX DATA INSERTION
-- =========================================================================

-- 1. Create or update teachers table (cross-device teacher list for students)
CREATE TABLE IF NOT EXISTS public.teachers (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  department TEXT DEFAULT 'Computer Systems Servicing / ICT',
  employee_id TEXT DEFAULT '',
  password TEXT DEFAULT 'password123',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.teachers ADD COLUMN IF NOT EXISTS full_name TEXT DEFAULT 'DepEd QC Teacher';
ALTER TABLE public.teachers ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.teachers ADD COLUMN IF NOT EXISTS department TEXT DEFAULT 'Computer Systems Servicing / ICT';
ALTER TABLE public.teachers ADD COLUMN IF NOT EXISTS employee_id TEXT DEFAULT '';
ALTER TABLE public.teachers ADD COLUMN IF NOT EXISTS password TEXT DEFAULT 'password123';
ALTER TABLE public.teachers ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

-- 2. Create or update student_accounts table (cross-device student login)
CREATE TABLE IF NOT EXISTS public.student_accounts (
  id TEXT PRIMARY KEY,
  lrn TEXT UNIQUE NOT NULL,
  first_name TEXT DEFAULT '',
  middle_initial TEXT DEFAULT '',
  last_name TEXT DEFAULT '',
  name TEXT NOT NULL,
  section TEXT DEFAULT '',
  teacher_id TEXT DEFAULT '',
  teacher_name TEXT DEFAULT '',
  teacher_email TEXT DEFAULT '',
  password TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.student_accounts ADD COLUMN IF NOT EXISTS lrn TEXT;
ALTER TABLE public.student_accounts ADD COLUMN IF NOT EXISTS first_name TEXT DEFAULT '';
ALTER TABLE public.student_accounts ADD COLUMN IF NOT EXISTS middle_initial TEXT DEFAULT '';
ALTER TABLE public.student_accounts ADD COLUMN IF NOT EXISTS last_name TEXT DEFAULT '';
ALTER TABLE public.student_accounts ADD COLUMN IF NOT EXISTS name TEXT DEFAULT 'Student';
ALTER TABLE public.student_accounts ADD COLUMN IF NOT EXISTS section TEXT DEFAULT '';
ALTER TABLE public.student_accounts ADD COLUMN IF NOT EXISTS teacher_id TEXT DEFAULT '';
ALTER TABLE public.student_accounts ADD COLUMN IF NOT EXISTS teacher_name TEXT DEFAULT '';
ALTER TABLE public.student_accounts ADD COLUMN IF NOT EXISTS teacher_email TEXT DEFAULT '';
ALTER TABLE public.student_accounts ADD COLUMN IF NOT EXISTS password TEXT DEFAULT '';
ALTER TABLE public.student_accounts ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();

-- 3. Create or update student_scores table
CREATE TABLE IF NOT EXISTS public.student_scores (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  student_name TEXT,
  full_name TEXT,
  name TEXT,
  section TEXT,
  os_type TEXT,
  task_title TEXT,
  total_earned INT,
  total_max INT,
  percentage INT,
  grade TEXT,
  passed BOOLEAN,
  completion_time_seconds INT DEFAULT 60,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  details JSONB
);

-- Ensure missing columns are added and NOT NULL constraints relaxed
ALTER TABLE public.student_scores ADD COLUMN IF NOT EXISTS student_name TEXT DEFAULT 'Anonymous';
ALTER TABLE public.student_scores ADD COLUMN IF NOT EXISTS full_name TEXT DEFAULT 'Anonymous';
ALTER TABLE public.student_scores ADD COLUMN IF NOT EXISTS name TEXT DEFAULT 'Anonymous';
ALTER TABLE public.student_scores ADD COLUMN IF NOT EXISTS section TEXT DEFAULT 'General';
ALTER TABLE public.student_scores ADD COLUMN IF NOT EXISTS os_type TEXT DEFAULT 'WIN10';
ALTER TABLE public.student_scores ADD COLUMN IF NOT EXISTS task_title TEXT DEFAULT 'OS Task';
ALTER TABLE public.student_scores ADD COLUMN IF NOT EXISTS total_earned INT DEFAULT 0;
ALTER TABLE public.student_scores ADD COLUMN IF NOT EXISTS total_max INT DEFAULT 100;
ALTER TABLE public.student_scores ADD COLUMN IF NOT EXISTS percentage INT DEFAULT 0;
ALTER TABLE public.student_scores ADD COLUMN IF NOT EXISTS grade TEXT DEFAULT 'N/A';
ALTER TABLE public.student_scores ADD COLUMN IF NOT EXISTS passed BOOLEAN DEFAULT false;
ALTER TABLE public.student_scores ADD COLUMN IF NOT EXISTS completion_time_seconds INT DEFAULT 60;
ALTER TABLE public.student_scores ADD COLUMN IF NOT EXISTS details JSONB;

-- Drop NOT NULL constraints on columns that might cause insert errors
ALTER TABLE public.student_scores ALTER COLUMN student_name DROP NOT NULL;
ALTER TABLE public.student_scores ALTER COLUMN full_name DROP NOT NULL;
ALTER TABLE public.student_scores ALTER COLUMN section DROP NOT NULL;

-- 4. Create or update evaluations table
CREATE TABLE IF NOT EXISTS public.evaluations (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  student_name TEXT,
  full_name TEXT,
  section TEXT,
  os_type TEXT,
  task_title TEXT,
  score INT,
  grade TEXT,
  passed BOOLEAN,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.evaluations ADD COLUMN IF NOT EXISTS student_name TEXT DEFAULT 'Anonymous';
ALTER TABLE public.evaluations ADD COLUMN IF NOT EXISTS full_name TEXT DEFAULT 'Anonymous';
ALTER TABLE public.evaluations ADD COLUMN IF NOT EXISTS section TEXT DEFAULT 'General';
ALTER TABLE public.evaluations ADD COLUMN IF NOT EXISTS os_type TEXT DEFAULT 'WIN10';
ALTER TABLE public.evaluations ADD COLUMN IF NOT EXISTS task_title TEXT DEFAULT 'OS Task';
ALTER TABLE public.evaluations ADD COLUMN IF NOT EXISTS score INT DEFAULT 0;
ALTER TABLE public.evaluations ADD COLUMN IF NOT EXISTS grade TEXT DEFAULT 'N/A';
ALTER TABLE public.evaluations ADD COLUMN IF NOT EXISTS passed BOOLEAN DEFAULT false;

-- 5. Create or update students table
CREATE TABLE IF NOT EXISTS public.students (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT,
  full_name TEXT,
  student_name TEXT,
  section TEXT,
  score INT,
  grade TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.students ADD COLUMN IF NOT EXISTS name TEXT DEFAULT 'Anonymous';
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS full_name TEXT DEFAULT 'Anonymous';
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS student_name TEXT DEFAULT 'Anonymous';
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS section TEXT DEFAULT 'General';
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS score INT DEFAULT 0;
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS grade TEXT DEFAULT 'N/A';
ALTER TABLE public.students ALTER COLUMN full_name DROP NOT NULL;
ALTER TABLE public.students ALTER COLUMN name DROP NOT NULL;

-- 6. CRITICAL: Disable Row Level Security (RLS) on all tables so anonymous submissions work
ALTER TABLE public.teachers DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_accounts DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_scores DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluations DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.students DISABLE ROW LEVEL SECURITY;

-- 7. Grant permissions to anonymous users
GRANT ALL ON TABLE public.teachers TO anon, authenticated, postgres, service_role;
GRANT ALL ON TABLE public.student_accounts TO anon, authenticated, postgres, service_role;
GRANT ALL ON TABLE public.student_scores TO anon, authenticated, postgres, service_role;
GRANT ALL ON TABLE public.evaluations TO anon, authenticated, postgres, service_role;
GRANT ALL ON TABLE public.students TO anon, authenticated, postgres, service_role;
`;

export async function saveStudentScoreToSupabase(result: EvaluationResult): Promise<{ success: boolean; error?: string }> {
  // 1. Always save to LocalStorage cache first
  try {
    const existingStr = localStorage.getItem('os_simulator_student_logs');
    const existingLogs: EvaluationResult[] = existingStr ? JSON.parse(existingStr) : [];

    // Check for existing record with same student and timestamp window
    const isAlreadySaved = existingLogs.some(
      (l) => l.student.name === result.student.name && l.timestamp === result.timestamp
    );

    if (!isAlreadySaved) {
      existingLogs.unshift(result);
      localStorage.setItem('os_simulator_student_logs', JSON.stringify(existingLogs.slice(0, 100)));
    }
  } catch (localStorageErr) {
    console.warn('Failed to save to local cache:', localStorageErr);
  }

  let successCount = 0;
  let lastErrorMsg = '';
  const fallbackName = result.student.name || 'Anonymous Student';

  // A. Try `student_scores` table
  const studentScoresPayload = {
    student_name: fallbackName,
    full_name: fallbackName,
    name: fallbackName,
    student_id: result.student.studentId || '',
    first_name: result.student.firstName || '',
    middle_initial: result.student.middleInitial || '',
    last_name: result.student.lastName || '',
    teacher_name: result.student.teacherName || '',
    teacher_email: result.student.teacherEmail || '',
    section: result.student.section || 'General',
    os_type: (result.selectedOS || 'win10').toUpperCase(),
    task_title: result.task?.title || 'OS Installation Task',
    total_earned: Number(result.totalEarned || 0),
    total_max: Number(result.totalMax || 100),
    percentage: Number(result.percentage || 0),
    grade: String(result.grade || 'N/A'),
    passed: Boolean(result.passed),
    completion_time_seconds: Number(result.completionTimeSeconds || 60),
    details: {
      scoreDetails: result.scoreDetails || [],
      student: result.student
    }
  };

  const scoresInsert = await trySmartInsert('student_scores', studentScoresPayload, fallbackName);
  if (scoresInsert.success) {
    successCount++;
  } else if (scoresInsert.error) {
    lastErrorMsg = scoresInsert.error;
  }

  // B. Try `evaluations` table
  const evalPayload = {
    student_name: fallbackName,
    full_name: fallbackName,
    name: fallbackName,
    section: result.student.section || 'General',
    os_type: (result.selectedOS || 'win10').toUpperCase(),
    task_title: result.task?.title || 'OS Installation Task',
    score: Number(result.percentage || 0),
    grade: String(result.grade || 'N/A'),
    passed: Boolean(result.passed)
  };

  const evalInsert = await trySmartInsert('evaluations', evalPayload, fallbackName);
  if (evalInsert.success) {
    successCount++;
  } else if (evalInsert.error) {
    lastErrorMsg = evalInsert.error;
  }

  // C. Try `students` table
  const studentPayload = {
    name: fallbackName,
    full_name: fallbackName,
    student_name: fallbackName,
    section: result.student.section || 'General',
    score: Number(result.percentage || 0),
    grade: String(result.grade || 'N/A')
  };

  const studentInsert = await trySmartInsert('students', studentPayload, fallbackName);
  if (studentInsert.success) {
    successCount++;
  } else if (studentInsert.error) {
    lastErrorMsg = studentInsert.error;
  }

  if (successCount > 0) {
    return { success: true };
  } else {
    return {
      success: false,
      error: lastErrorMsg || 'Row Level Security (RLS) is blocking inserts. Disable RLS in Supabase SQL Editor.'
    };
  }
}

export async function fetchStudentScoresFromSupabase(): Promise<EvaluationResult[]> {
  let dbResults: EvaluationResult[] = [];

  // 1. Attempt fetch from Supabase table student_scores (excluding system registry rows)
  try {
    const { data, error } = await supabase
      .from('student_scores')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && data && data.length > 0) {
      dbResults = data
        .filter((row) => !isRegistryRow(row))
        .map((row) => {
          const studentDetail = row.details?.student || {};
          return {
            student: {
              name: row.student_name || row.full_name || row.name || studentDetail.name || 'Anonymous Student',
              section: row.section || studentDetail.section || 'General',
              studentId: row.student_id || studentDetail.studentId || '',
              firstName: row.first_name || studentDetail.firstName || '',
              middleInitial: row.middle_initial || studentDetail.middleInitial || '',
              lastName: row.last_name || studentDetail.lastName || '',
              teacherName: row.teacher_name || studentDetail.teacherName || '',
              teacherEmail: row.teacher_email || studentDetail.teacherEmail || ''
            },
            task: {
              id: 'task_db',
              title: row.task_title || 'OS Installation Task',
              os: (row.os_type || 'win10').toLowerCase() as any,
              diskSizeGB: 250,
              biosReq: { bootOrder: 'usb_first', bootMode: 'legacy', sataMode: 'ahci', secureBoot: false, tpmEnabled: false },
              partitionReq: { primarySizeGB: 100, primaryToleranceGB: 5, secondPartitionRequired: false, formatTargetPartition: true, targetPartitionIndex: 1 },
              description: row.task_title || 'OS Installation Task'
            },
            selectedOS: (row.os_type || 'win10').toLowerCase() as any,
            scoreDetails: Array.isArray(row.details) ? row.details : (row.details?.scoreDetails || []),
            totalEarned: row.total_earned || 0,
            totalMax: row.total_max || 100,
            percentage: row.percentage || 0,
            grade: row.grade || 'N/A',
            passed: Boolean(row.passed),
            completionTimeSeconds: row.completion_time_seconds || 60,
            timestamp: new Date(row.created_at || Date.now()).toLocaleString()
          };
        });
    } else if (error) {
      console.warn('Supabase fetch student_scores error:', error.message);
    }
  } catch (err) {
    console.warn('Failed to fetch from Supabase:', err);
  }

  // 2. Fallback fetch from evaluations table if student_scores was empty
  if (dbResults.length === 0) {
    try {
      const { data, error } = await supabase
        .from('evaluations')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data && data.length > 0) {
        dbResults = data
          .filter((row) => !isRegistryRow(row))
          .map((row) => ({
            student: { name: row.student_name || row.full_name || row.name || 'Anonymous Student', section: row.section || 'General' },
            task: {
              id: 'task_eval',
              title: row.task_title || 'OS Installation Task',
              os: (row.os_type || 'win10').toLowerCase() as any,
              diskSizeGB: 250,
              biosReq: { bootOrder: 'usb_first', bootMode: 'legacy', sataMode: 'ahci', secureBoot: false, tpmEnabled: false },
              partitionReq: { primarySizeGB: 100, primaryToleranceGB: 5, secondPartitionRequired: false, formatTargetPartition: true, targetPartitionIndex: 1 },
              description: row.task_title || 'OS Installation Task'
            },
            selectedOS: (row.os_type || 'win10').toLowerCase() as any,
            scoreDetails: [],
            totalEarned: row.score || 0,
            totalMax: 100,
            percentage: row.score || 0,
            grade: row.grade || 'N/A',
            passed: Boolean(row.passed),
            completionTimeSeconds: 60,
            timestamp: new Date(row.created_at || Date.now()).toLocaleString()
          }));
      }
    } catch (err) {
      console.warn('Failed to fetch evaluations:', err);
    }
  }

  // 3. Fallback fetch from students table if evaluations was also empty
  if (dbResults.length === 0) {
    try {
      const { data, error } = await supabase
        .from('students')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data && data.length > 0) {
        dbResults = data
          .filter((row) => !isRegistryRow(row))
          .map((row) => ({
            student: { name: row.student_name || row.full_name || row.name || 'Anonymous Student', section: row.section || 'General' },
            task: {
              id: 'task_students',
              title: 'OS Installation Task',
              os: 'win10' as any,
              diskSizeGB: 250,
              biosReq: { bootOrder: 'usb_first', bootMode: 'legacy', sataMode: 'ahci', secureBoot: false, tpmEnabled: false },
              partitionReq: { primarySizeGB: 100, primaryToleranceGB: 5, secondPartitionRequired: false, formatTargetPartition: true, targetPartitionIndex: 1 },
              description: 'OS Installation Task'
            },
            selectedOS: 'win10' as any,
            scoreDetails: [],
            totalEarned: row.score || 0,
            totalMax: 100,
            percentage: row.score || 0,
            grade: row.grade || 'N/A',
            passed: (row.score || 0) >= 75,
            completionTimeSeconds: 60,
            timestamp: new Date(row.created_at || Date.now()).toLocaleString()
          }));
      }
    } catch (err) {
      console.warn('Failed to fetch students:', err);
    }
  }

  // 4. Fetch local storage backup and merge
  let localResults: EvaluationResult[] = [];
  try {
    const stored = localStorage.getItem('os_simulator_student_logs');
    if (stored) {
      localResults = (JSON.parse(stored) as EvaluationResult[]).filter((item) => !isRegistryRow(item));
    }
  } catch (e) {
    console.warn('Failed to read local storage logs:', e);
  }

  // Combine and remove duplicates
  const combined = [...dbResults];
  for (const localItem of localResults) {
    const exists = combined.some(
      (dbItem) => dbItem.student.name === localItem.student.name && dbItem.timestamp === localItem.timestamp
    );
    if (!exists) {
      combined.push(localItem);
    }
  }

  return combined;
}
