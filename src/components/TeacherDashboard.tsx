import React, { useState, useEffect, useMemo } from 'react';
import { TeacherAccount, StudentAccount, EvaluationResult } from '../types';
import {
  fetchStudentScoresFromSupabase,
  fetchRegisteredStudents,
  deleteRegisteredStudentAccount,
  ensureTeacherSyncedToCloud,
  buildTeacherInviteUrl,
  SQL_SETUP_SCRIPT
} from '../lib/supabase';
import {
  Briefcase,
  Users,
  Award,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  Filter,
  Download,
  RefreshCw,
  LogOut,
  Monitor,
  ExternalLink,
  ChevronRight,
  Shield,
  FileSpreadsheet,
  Cpu,
  HardDrive,
  Check,
  AlertCircle,
  HelpCircle,
  School,
  IdCard,
  X,
  FolderArchive,
  Trash2,
  RotateCcw,
  AlertTriangle,
  Link2,
  Copy,
  Database,
  TrendingUp,
  TrendingDown,
  History,
  Trophy,
  Minus,
  ArrowRight
} from 'lucide-react';

interface TeacherDashboardProps {
  teacher: TeacherAccount;
  onLogout: () => void;
  onLaunchSimulator: () => void;
}

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({
  teacher,
  onLogout,
  onLaunchSimulator
}) => {
  const [logs, setLogs] = useState<EvaluationResult[]>([]);
  const [registeredStudents, setRegisteredStudents] = useState<StudentAccount[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [viewScope, setViewScope] = useState<'my_students' | 'all'>('my_students');
  const [activeView, setActiveView] = useState<'students' | 'gradebook' | 'archived'>('students');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedSection, setSelectedSection] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState<'ALL' | 'PASS' | 'FAIL'>('ALL');
  const [selectedOS, setSelectedOS] = useState<'ALL' | 'win7' | 'win10' | 'win11'>('ALL');
  const [selectedAttemptFilter, setSelectedAttemptFilter] = useState<'ALL' | 'RETRIED' | 'IMPROVED' | 'NOT_STARTED'>('ALL');
  const [selectedStudentDetail, setSelectedStudentDetail] = useState<EvaluationResult | null>(null);
  const [recordToDelete, setRecordToDelete] = useState<EvaluationResult | null>(null);
  const [studentAccountToDelete, setStudentAccountToDelete] = useState<StudentAccount | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [cloudSyncState, setCloudSyncState] = useState<{
    status: 'checking' | 'synced' | 'error';
    error?: string;
  }>({ status: 'checking' });
  const [copiedInviteLink, setCopiedInviteLink] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [showSqlBox, setShowSqlBox] = useState(false);

  const syncTeacherProfile = async () => {
    setCloudSyncState({ status: 'checking' });
    const res = await ensureTeacherSyncedToCloud(teacher);
    if (res.synced) {
      setCloudSyncState({ status: 'synced' });
    } else {
      setCloudSyncState({
        status: 'error',
        error: res.error || 'Supabase blocked teacher sync.'
      });
    }
  };

  useEffect(() => {
    loadData();
    syncTeacherProfile();
  }, [teacher]);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [records, studentAccounts] = await Promise.all([
        fetchStudentScoresFromSupabase(),
        fetchRegisteredStudents()
      ]);

      // Read archived and deleted keys from local storage
      let archivedKeys: string[] = [];
      let deletedKeys: string[] = [];
      try {
        const storedArchived = localStorage.getItem('depedqc_archived_record_ids');
        if (storedArchived) archivedKeys = JSON.parse(storedArchived);
        const storedDeleted = localStorage.getItem('depedqc_deleted_record_ids');
        if (storedDeleted) deletedKeys = JSON.parse(storedDeleted);
      } catch (e) {
        console.warn(e);
      }

      // Filter deleted records and tag archived ones
      const processed = records
        .filter((r) => {
          const key = r.id || `${r.student.name}_${r.student.studentId || 'st'}_${r.timestamp}`;
          return !deletedKeys.includes(key);
        })
        .map((r) => {
          const key = r.id || `${r.student.name}_${r.student.studentId || 'st'}_${r.timestamp}`;
          return {
            ...r,
            archived: archivedKeys.includes(key) || Boolean(r.archived)
          };
        });

      setLogs(processed);
      setRegisteredStudents(studentAccounts);
    } catch (e) {
      console.warn('Failed to load student scores & accounts:', e);
    } finally {
      setIsLoading(false);
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 4500);
  };

  const copyTextToClipboard = async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        return true;
      } catch {
        return false;
      }
    }
  };

  const handleCopyStudentInviteLink = async () => {
    const inviteUrl = buildTeacherInviteUrl(teacher);
    const copied = await copyTextToClipboard(inviteUrl);
    if (copied) {
      setCopiedInviteLink(true);
      setTimeout(() => setCopiedInviteLink(false), 3000);
      showToast('Student invite link copied! Students who open this link will automatically see your name.');
    } else {
      showToast(`Share this link with students: ${inviteUrl}`);
    }
  };

  const handleCopySqlScript = async () => {
    const copied = await copyTextToClipboard(SQL_SETUP_SCRIPT);
    if (copied) {
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 3000);
      showToast('Supabase SQL setup script copied! Paste and Run it in Supabase Dashboard -> SQL Editor.');
    }
  };

  const handleToggleArchive = (record: EvaluationResult, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const recordKey = record.id || `${record.student.name}_${record.student.studentId || 'st'}_${record.timestamp}`;
    const isCurrentlyArchived = Boolean(record.archived);

    let archivedKeys: string[] = [];
    try {
      const stored = localStorage.getItem('depedqc_archived_record_ids');
      if (stored) archivedKeys = JSON.parse(stored);
    } catch (err) {
      console.warn(err);
    }

    let updatedArchivedKeys: string[];
    if (isCurrentlyArchived) {
      updatedArchivedKeys = archivedKeys.filter((k) => k !== recordKey);
    } else {
      updatedArchivedKeys = [...archivedKeys, recordKey];
    }

    try {
      localStorage.setItem('depedqc_archived_record_ids', JSON.stringify(updatedArchivedKeys));
    } catch (err) {
      console.warn(err);
    }

    setLogs((prev) =>
      prev.map((item) => {
        const itemKey = item.id || `${item.student.name}_${item.student.studentId || 'st'}_${item.timestamp}`;
        if (itemKey === recordKey) {
          return { ...item, archived: !isCurrentlyArchived };
        }
        return item;
      })
    );

    if (selectedStudentDetail) {
      const selKey = selectedStudentDetail.id || `${selectedStudentDetail.student.name}_${selectedStudentDetail.student.studentId || 'st'}_${selectedStudentDetail.timestamp}`;
      if (selKey === recordKey) {
        setSelectedStudentDetail({ ...selectedStudentDetail, archived: !isCurrentlyArchived });
      }
    }

    showToast(
      !isCurrentlyArchived
        ? `Archived student record for ${record.student.name}.`
        : `Restored ${record.student.name} to active student list.`
    );
  };

  const handleConfirmDelete = () => {
    if (!recordToDelete) return;

    const recordKey = recordToDelete.id || `${recordToDelete.student.name}_${recordToDelete.student.studentId || 'st'}_${recordToDelete.timestamp}`;
    const studentLrn = (recordToDelete.student.studentId || recordToDelete.student.lrn || '').trim();

    let deletedKeys: string[] = [];
    try {
      const stored = localStorage.getItem('depedqc_deleted_record_ids');
      if (stored) deletedKeys = JSON.parse(stored);
      if (!deletedKeys.includes(recordKey)) {
        deletedKeys.push(recordKey);
        localStorage.setItem('depedqc_deleted_record_ids', JSON.stringify(deletedKeys));
      }
    } catch (err) {
      console.warn(err);
    }

    try {
      const storedLogs = localStorage.getItem('os_simulator_student_logs');
      if (storedLogs) {
        const parsedLogs: EvaluationResult[] = JSON.parse(storedLogs);
        const filtered = parsedLogs.filter((item) => {
          const itemKey = item.id || `${item.student.name}_${item.student.studentId || 'st'}_${item.timestamp}`;
          return itemKey !== recordKey;
        });
        localStorage.setItem('os_simulator_student_logs', JSON.stringify(filtered));
      }
    } catch (err) {
      console.warn(err);
    }

    if (studentLrn) {
      try {
        const storedStudents = localStorage.getItem('depedqc_registered_students');
        if (storedStudents) {
          const parsedStudents = JSON.parse(storedStudents);
          const filteredStudents = parsedStudents.filter((s: any) => s.lrn.toLowerCase() !== studentLrn.toLowerCase());
          localStorage.setItem('depedqc_registered_students', JSON.stringify(filteredStudents));
        }
      } catch (err) {
        console.warn(err);
      }
    }

    setLogs((prev) =>
      prev.filter((item) => {
        const itemKey = item.id || `${item.student.name}_${item.student.studentId || 'st'}_${item.timestamp}`;
        return itemKey !== recordKey;
      })
    );

    if (selectedStudentDetail) {
      const selKey = selectedStudentDetail.id || `${selectedStudentDetail.student.name}_${selectedStudentDetail.student.studentId || 'st'}_${selectedStudentDetail.timestamp}`;
      if (selKey === recordKey) {
        setSelectedStudentDetail(null);
      }
    }

    const name = recordToDelete.student.name;
    setRecordToDelete(null);
    showToast(`Permanently deleted student record for ${name}.`);
  };

  // Add demo assessment under this teacher for immediate verification
  const handleSeedSampleSubmission = () => {
    const sampleRecord: EvaluationResult = {
      student: {
        studentId: '2024-10492',
        firstName: 'Juan',
        middleInitial: 'P.',
        lastName: 'Dela Cruz',
        name: 'Juan P. Dela Cruz',
        section: 'Grade 11 - TVL ICT 1',
        teacherId: teacher.id,
        teacherName: teacher.fullName,
        teacherEmail: teacher.email
      },
      task: {
        id: 'task_sample',
        title: 'Windows 10 UEFI & Custom 150GB Partitioning',
        os: 'win10',
        diskSizeGB: 500,
        biosReq: {
          bootOrder: 'usb_first',
          bootMode: 'uefi',
          sataMode: 'ahci',
          secureBoot: true,
          tpmEnabled: false
        },
        partitionReq: {
          primarySizeGB: 150,
          primaryToleranceGB: 5,
          secondPartitionRequired: true,
          secondPartitionSizeGB: 300,
          formatTargetPartition: true,
          targetPartitionIndex: 1
        },
        description: 'Configure UEFI Boot Mode with Secure Boot ENABLED and SATA AHCI mode. Set UEFI USB as 1st Boot Device. Create a 150 GB System Partition for Windows 10 Pro and a 300 GB Data Partition.'
      },
      selectedOS: 'win10',
      scoreDetails: [
        { category: 'BIOS/UEFI Configuration', item: 'Boot Order Priority (USB 1st)', earned: 10, max: 10, passed: true, feedback: 'Correctly configured USB as the 1st boot device.' },
        { category: 'BIOS/UEFI Configuration', item: 'Boot Mode (UEFI/Legacy)', earned: 10, max: 10, passed: true, feedback: 'UEFI mode correctly set for Windows 10.' },
        { category: 'BIOS/UEFI Configuration', item: 'SATA Controller Mode', earned: 5, max: 5, passed: true, feedback: 'AHCI mode enabled for SATA SSD/HDD.' },
        { category: 'BIOS/UEFI Configuration', item: 'Secure Boot Security', earned: 5, max: 5, passed: true, feedback: 'Secure Boot properly enabled.' },
        { category: 'Disk Partitioning Accuracy', item: 'Target Partition Size (150 GB)', earned: 25, max: 25, passed: true, feedback: 'Exact 153,600 MB (150 GB) created.' },
        { category: 'Disk Partitioning Accuracy', item: 'Secondary Data Partition (300 GB)', earned: 10, max: 10, passed: true, feedback: 'Secondary 300 GB volume created for data.' },
        { category: 'Disk Partitioning Accuracy', item: 'Target Partition Formatted', earned: 5, max: 5, passed: true, feedback: 'Partition formatted successfully before OS setup.' },
        { category: 'OS Selection & Setup', item: 'Windows Version Selection', earned: 10, max: 10, passed: true, feedback: 'Windows 10 Pro edition selected.' },
        { category: 'OS Selection & Setup', item: 'Installation Type', earned: 10, max: 10, passed: true, feedback: 'Clean Custom installation performed.' },
        { category: 'System Workflow & Reboot', item: 'Reboot & Settings Saved', earned: 10, max: 10, passed: true, feedback: 'Saved BIOS configuration with F10.' }
      ],
      totalEarned: 100,
      totalMax: 100,
      percentage: 100,
      grade: 'A',
      passed: true,
      completionTimeSeconds: 245,
      timestamp: new Date().toLocaleString()
    };

    try {
      const existingStr = localStorage.getItem('os_simulator_student_logs');
      const existing: EvaluationResult[] = existingStr ? JSON.parse(existingStr) : [];
      existing.unshift(sampleRecord);
      localStorage.setItem('os_simulator_student_logs', JSON.stringify(existing));
    } catch (e) {
      console.warn(e);
    }

    setLogs((prev) => [sampleRecord, ...prev]);
  };

  const matchesTeacherScope = (
    assignedTeacherId?: string,
    assignedTeacherName?: string,
    assignedTeacherEmail?: string
  ): boolean => {
    if (viewScope === 'all') return true;
    const studentTeacherEmail = (assignedTeacherEmail || '').trim().toLowerCase();
    const studentTeacherName = (assignedTeacherName || '').trim().toLowerCase();
    const myEmail = teacher.email.trim().toLowerCase();
    const myName = teacher.fullName.trim().toLowerCase();

    return (
      (Boolean(studentTeacherEmail) && studentTeacherEmail === myEmail) ||
      (Boolean(assignedTeacherId) && assignedTeacherId === teacher.id) ||
      (Boolean(studentTeacherName) &&
        Boolean(myName) &&
        (studentTeacherName.includes(myName) || myName.includes(studentTeacherName)))
    );
  };

  const getRecordKey = (record: EvaluationResult): string =>
    record.id || `${record.student.name}_${record.student.studentId || 'st'}_${record.timestamp}`;

  // Return all active (non-archived) attempts for a student sorted chronologically: Attempt #1 -> #2 -> #3...
  const getAttemptsForStudent = (studentLike: {
    lrn?: string;
    studentId?: string;
    name?: string;
  }): EvaluationResult[] => {
    const cleanLrn = (studentLike.lrn || studentLike.studentId || '').trim().toLowerCase();
    const cleanName = (studentLike.name || '').trim().toLowerCase();

    const matched = logs
      .map((log, originalIndex) => ({ log, originalIndex }))
      .filter(({ log }) => {
        if (log.archived) return false;
        const logLrn = (log.student.studentId || log.student.lrn || '').trim().toLowerCase();
        const logName = (log.student.name || '').trim().toLowerCase();
        return (
          (Boolean(cleanLrn) && Boolean(logLrn) && logLrn === cleanLrn) ||
          (Boolean(cleanName) && logName === cleanName)
        );
      });

    matched.sort((a, b) => {
      const tA = Date.parse(a.log.timestamp);
      const tB = Date.parse(b.log.timestamp);
      if (!Number.isNaN(tA) && !Number.isNaN(tB) && tA !== tB) {
        return tA - tB;
      }
      // logs are newest-first from Supabase, so higher index is older
      return b.originalIndex - a.originalIndex;
    });

    return matched.map((m) => m.log);
  };

  const getStudentProgressSummary = (studentLike: {
    lrn?: string;
    studentId?: string;
    name?: string;
  }) => {
    const attempts = getAttemptsForStudent(studentLike);
    const attemptCount = attempts.length;
    if (attemptCount === 0) {
      return {
        attempts,
        attemptCount: 0,
        firstLog: undefined as EvaluationResult | undefined,
        latestLog: undefined as EvaluationResult | undefined,
        bestLog: undefined as EvaluationResult | undefined,
        improvement: null as number | null,
        bestGain: null as number | null
      };
    }

    const firstLog = attempts[0];
    const latestLog = attempts[attemptCount - 1];
    let bestLog = attempts[0];
    for (const att of attempts) {
      if (att.percentage >= bestLog.percentage) {
        bestLog = att;
      }
    }

    return {
      attempts,
      attemptCount,
      firstLog,
      latestLog,
      bestLog,
      improvement: attemptCount > 1 ? latestLog.percentage - firstLog.percentage : null,
      bestGain: attemptCount > 1 ? bestLog.percentage - firstLog.percentage : null
    };
  };

  // Precompute attempt number, best-score flag, and score delta for every active evaluation record
  const attemptMetaByKey = useMemo(() => {
    const meta = new Map<
      string,
      {
        attemptNumber: number;
        totalAttempts: number;
        isBest: boolean;
        prevDelta: number | null;
        firstDelta: number | null;
      }
    >();

    const groups = new Map<string, { log: EvaluationResult; originalIndex: number }[]>();

    logs.forEach((log, originalIndex) => {
      if (log.archived) return;
      const lrn = (log.student.studentId || log.student.lrn || '').trim().toLowerCase();
      const name = (log.student.name || 'anonymous').trim().toLowerCase();
      const identityKey = lrn ? `lrn:${lrn}` : `name:${name}`;
      const existing = groups.get(identityKey) || [];
      existing.push({ log, originalIndex });
      groups.set(identityKey, existing);
    });

    groups.forEach((entries) => {
      entries.sort((a, b) => {
        const tA = Date.parse(a.log.timestamp);
        const tB = Date.parse(b.log.timestamp);
        if (!Number.isNaN(tA) && !Number.isNaN(tB) && tA !== tB) {
          return tA - tB;
        }
        return b.originalIndex - a.originalIndex;
      });

      let bestPct = -1;
      let bestIndex = 0;
      entries.forEach((entry, idx) => {
        if (entry.log.percentage >= bestPct) {
          bestPct = entry.log.percentage;
          bestIndex = idx;
        }
      });

      const totalAttempts = entries.length;
      const firstPct = entries[0].log.percentage;

      entries.forEach((entry, idx) => {
        const key = getRecordKey(entry.log);
        meta.set(key, {
          attemptNumber: idx + 1,
          totalAttempts,
          isBest: idx === bestIndex && totalAttempts > 1,
          prevDelta: idx > 0 ? entry.log.percentage - entries[idx - 1].log.percentage : null,
          firstDelta: idx > 0 ? entry.log.percentage - firstPct : null
        });
      });
    });

    return meta;
  }, [logs]);

  const handleConfirmDeleteStudentAccount = async () => {
    if (!studentAccountToDelete) return;
    const target = studentAccountToDelete;
    await deleteRegisteredStudentAccount(target.lrn);
    setRegisteredStudents((prev) =>
      prev.filter((s) => s.lrn.trim().toLowerCase() !== target.lrn.trim().toLowerCase())
    );
    setStudentAccountToDelete(null);
    showToast(`Removed student account for ${target.name} (${target.lrn}).`);
  };

  // Filter registered student accounts
  const filteredRegisteredStudents = useMemo(() => {
    return registeredStudents.filter((student) => {
      // 1. Teacher Scope
      if (!matchesTeacherScope(student.teacherId, student.teacherName, student.teacherEmail)) {
        return false;
      }

      // 2. Search Term (LRN, Name, Section, Teacher)
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const matchesLrn = student.lrn.toLowerCase().includes(term);
        const matchesName = student.name.toLowerCase().includes(term);
        const matchesSection = (student.section || '').toLowerCase().includes(term);
        const matchesTeacher = (student.teacherName || '').toLowerCase().includes(term);
        if (!matchesLrn && !matchesName && !matchesSection && !matchesTeacher) return false;
      }

      // 3. Section Filter
      if (selectedSection !== 'ALL' && student.section !== selectedSection) {
        return false;
      }

      const progress = getStudentProgressSummary(student);

      // 4. Status Filter (based on best score so retried passers count as passed)
      if (selectedStatus !== 'ALL') {
        const refLog = progress.bestLog || progress.latestLog;
        if (selectedStatus === 'PASS' && (!refLog || !refLog.passed)) return false;
        if (selectedStatus === 'FAIL' && (!refLog || refLog.passed)) return false;
      }

      // 5. OS Filter
      if (selectedOS !== 'ALL') {
        if (!progress.attempts.some((a) => a.selectedOS === selectedOS)) return false;
      }

      // 6. Attempt / Progress Filter
      if (selectedAttemptFilter === 'RETRIED' && progress.attemptCount < 2) return false;
      if (
        selectedAttemptFilter === 'IMPROVED' &&
        (progress.attemptCount < 2 || (progress.bestGain ?? 0) <= 0)
      ) {
        return false;
      }
      if (selectedAttemptFilter === 'NOT_STARTED' && progress.attemptCount > 0) return false;

      return true;
    });
  }, [
    registeredStudents,
    logs,
    viewScope,
    teacher,
    searchTerm,
    selectedSection,
    selectedStatus,
    selectedOS,
    selectedAttemptFilter
  ]);

  // Filter evaluation logs
  const filteredLogs = useMemo(() => {
    return logs.filter((record) => {
      // 0. Archive Status Filter
      const isArchived = Boolean(record.archived);
      if (activeView === 'archived' && !isArchived) return false;
      if (activeView !== 'archived' && isArchived) return false;

      // 1. Teacher Scope
      if (
        !matchesTeacherScope(
          record.student.teacherId,
          record.student.teacherName,
          record.student.teacherEmail
        )
      ) {
        return false;
      }

      // 2. Search Term (Student ID, Name, Section)
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const matchesId = (record.student.studentId || '').toLowerCase().includes(term);
        const matchesName = record.student.name.toLowerCase().includes(term);
        const matchesSection = record.student.section.toLowerCase().includes(term);
        if (!matchesId && !matchesName && !matchesSection) return false;
      }

      // 3. Section Filter
      if (selectedSection !== 'ALL') {
        if (record.student.section !== selectedSection) return false;
      }

      // 4. Status Filter
      if (selectedStatus === 'PASS' && !record.passed) return false;
      if (selectedStatus === 'FAIL' && record.passed) return false;

      // 5. OS Filter
      if (selectedOS !== 'ALL' && record.selectedOS !== selectedOS) return false;

      // 6. Attempt / Progress Filter
      if (selectedAttemptFilter !== 'ALL') {
        const meta = attemptMetaByKey.get(getRecordKey(record));
        if (selectedAttemptFilter === 'RETRIED' && (!meta || meta.totalAttempts < 2)) return false;
        if (
          selectedAttemptFilter === 'IMPROVED' &&
          (!meta || meta.totalAttempts < 2 || (meta.firstDelta ?? 0) <= 0)
        ) {
          return false;
        }
        if (selectedAttemptFilter === 'NOT_STARTED') return false;
      }

      return true;
    });
  }, [
    logs,
    activeView,
    viewScope,
    teacher,
    searchTerm,
    selectedSection,
    selectedStatus,
    selectedOS,
    selectedAttemptFilter,
    attemptMetaByKey
  ]);

  // Unique sections list for filtering (combined from accounts + evaluation logs)
  const uniqueSections = useMemo(() => {
    const set = new Set<string>();
    registeredStudents.forEach((s) => {
      if (s.section) set.add(s.section);
    });
    logs.forEach((l) => {
      if (l.student.section) set.add(l.student.section);
    });
    return Array.from(set).sort();
  }, [registeredStudents, logs]);

  const activeLogsCount = useMemo(() => {
    return logs.filter((l) => !l.archived).length;
  }, [logs]);

  const archivedLogsCount = useMemo(() => {
    return logs.filter((l) => Boolean(l.archived)).length;
  }, [logs]);

  const scopedRegisteredCount = useMemo(() => {
    return registeredStudents.filter((s) =>
      matchesTeacherScope(s.teacherId, s.teacherName, s.teacherEmail)
    ).length;
  }, [registeredStudents, viewScope, teacher]);

  // Statistics
  const stats = useMemo(() => {
    const total = filteredLogs.length;
    if (total === 0) {
      return { total: 0, passed: 0, passRate: 0, avgScore: 0, honors: 0 };
    }
    const passed = filteredLogs.filter((r) => r.passed).length;
    const honors = filteredLogs.filter((r) => r.percentage >= 90).length;
    const totalScore = filteredLogs.reduce((acc, r) => acc + r.percentage, 0);
    const avgScore = Math.round(totalScore / total);
    const passRate = Math.round((passed / total) * 100);

    return { total, passed, passRate, avgScore, honors };
  }, [filteredLogs]);

  // Retry & Improvement summary across scoped students
  const retryStats = useMemo(() => {
    let retryingStudents = 0;
    let improvedStudents = 0;
    const seen = new Set<string>();

    registeredStudents.forEach((student) => {
      if (!matchesTeacherScope(student.teacherId, student.teacherName, student.teacherEmail)) return;
      const key = `lrn:${student.lrn.trim().toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);

      const summary = getStudentProgressSummary(student);
      if (summary.attemptCount >= 2) {
        retryingStudents += 1;
        if ((summary.bestGain ?? 0) > 0) {
          improvedStudents += 1;
        }
      }
    });

    // Also include students who have evaluation logs without a matching registered account
    logs.forEach((log) => {
      if (log.archived) return;
      if (!matchesTeacherScope(log.student.teacherId, log.student.teacherName, log.student.teacherEmail)) return;
      const lrn = (log.student.studentId || log.student.lrn || '').trim().toLowerCase();
      const key = lrn ? `lrn:${lrn}` : `name:${log.student.name.trim().toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);

      const summary = getStudentProgressSummary(log.student);
      if (summary.attemptCount >= 2) {
        retryingStudents += 1;
        if ((summary.bestGain ?? 0) > 0) {
          improvedStudents += 1;
        }
      }
    });

    return { retryingStudents, improvedStudents };
  }, [registeredStudents, logs, viewScope, teacher]);

  // Export to DepEd Formatted CSV
  const exportToCSV = () => {
    if (activeView === 'students') {
      if (filteredRegisteredStudents.length === 0) return;

      const headers = [
        'LRN Number',
        'Student Full Name',
        'Year & Section',
        'Assigned Teacher',
        'Teacher Email',
        'Total Attempts',
        'First Score (%)',
        'Latest Score (%)',
        'Best Score (%)',
        'Improvement (%)',
        'Simulation Status',
        'Date Registered'
      ];

      const rows = filteredRegisteredStudents.map((s) => {
        const progress = getStudentProgressSummary(s);
        const refLog = progress.bestLog || progress.latestLog;
        return [
          `"${s.lrn}"`,
          `"${s.name}"`,
          `"${s.section || 'General'}"`,
          `"${s.teacherName || teacher.fullName}"`,
          `"${s.teacherEmail || ''}"`,
          progress.attemptCount,
          progress.firstLog ? `${progress.firstLog.percentage}%` : 'N/A',
          progress.latestLog ? `${progress.latestLog.percentage}%` : 'N/A',
          progress.bestLog ? `${progress.bestLog.percentage}%` : 'N/A',
          progress.bestGain !== null ? `${progress.bestGain > 0 ? '+' : ''}${progress.bestGain}%` : 'N/A',
          refLog ? (refLog.passed ? 'PASSED' : 'NEEDS IMPROVEMENT') : 'REGISTERED (NOT STARTED)',
          `"${new Date(s.createdAt || Date.now()).toLocaleString()}"`
        ];
      });

      const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement('a');
      link.setAttribute('href', encodedUri);
      link.setAttribute(
        'download',
        `DepEdQC_Student_Progress_${teacher.fullName.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.csv`
      );
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }

    if (filteredLogs.length === 0) return;

    const headers = [
      'Student ID',
      'Student Full Name',
      'Year & Section',
      'Assigned Teacher',
      'Attempt #',
      'Total Attempts',
      'OS Evaluated',
      'Task Title',
      'Score Earned',
      'Total Max',
      'Percentage (%)',
      'Letter Grade',
      'Assessment Status',
      'Completion Time (Seconds)',
      'Date & Time Completed',
      'Record Status'
    ];

    const rows = filteredLogs.map((r) => {
      const meta = attemptMetaByKey.get(getRecordKey(r));
      return [
        `"${r.student.studentId || 'N/A'}"`,
        `"${r.student.name}"`,
        `"${r.student.section}"`,
        `"${r.student.teacherName || teacher.fullName}"`,
        meta ? meta.attemptNumber : 1,
        meta ? meta.totalAttempts : 1,
        `"${(r.selectedOS || 'win10').toUpperCase()}"`,
        `"${r.task?.title || 'OS Installation Task'}"`,
        r.totalEarned,
        r.totalMax,
        `${r.percentage}%`,
        r.grade,
        r.passed ? 'PASSED' : 'NEEDS IMPROVEMENT',
        r.completionTimeSeconds || 60,
        `"${r.timestamp}"`,
        r.archived ? 'ARCHIVED' : 'ACTIVE'
      ];
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `DepEdQC_Student_OS_Scores_${teacher.fullName.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between selection:bg-indigo-500 selection:text-white">
      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur-md sticky top-0 z-40 px-4 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-600/20 text-white font-black text-sm">
            <School className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-400 bg-indigo-950/60 px-2 py-0.5 rounded border border-indigo-800/60">
                Teacher Dashboard
              </span>
              <span className="text-[10px] text-slate-400 font-medium hidden sm:inline">
                DepEd QC SDO • TVL Track
              </span>
            </div>
            <h1 className="text-sm sm:text-base font-extrabold text-white tracking-tight flex items-center gap-2">
              <span>{teacher.fullName}</span>
              <span className="text-xs font-normal text-slate-400">({teacher.email})</span>
            </h1>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleCopyStudentInviteLink}
            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl shadow-md flex items-center gap-1.5 transition-all cursor-pointer"
            title="Copy a direct link for your students that automatically displays and selects your teacher name"
          >
            {copiedInviteLink ? <Check className="w-4 h-4 text-emerald-300" /> : <Link2 className="w-4 h-4" />}
            <span>{copiedInviteLink ? 'Student Link Copied!' : 'Copy Student Link'}</span>
          </button>

          <button
            onClick={onLaunchSimulator}
            className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl shadow-md flex items-center gap-1.5 transition-all cursor-pointer"
            title="Launch the OS & BIOS Simulator for classroom demonstration"
          >
            <Monitor className="w-4 h-4" />
            <span className="hidden sm:inline">Launch Lab Simulator</span>
          </button>

          <button
            onClick={exportToCSV}
            disabled={activeView === 'students' ? filteredRegisteredStudents.length === 0 : filteredLogs.length === 0}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold rounded-xl shadow-md flex items-center gap-1.5 transition-all cursor-pointer"
            title="Export to CSV / Excel spreadsheet"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">Export CSV</span>
          </button>

          <button
            onClick={onLogout}
            className="px-3 py-2 bg-slate-800 hover:bg-rose-950/80 text-slate-300 hover:text-rose-300 text-xs font-semibold rounded-xl border border-slate-700 hover:border-rose-800/60 transition-all flex items-center gap-1.5 cursor-pointer"
            title="Log out of teacher account"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto w-full px-4 sm:px-8 py-6 flex-1 space-y-6">
        {/* Actionable Cloud Sync Warning (shown only when Supabase blocks teacher sync) */}
        {cloudSyncState.status === 'error' && (
          <div className="p-4 sm:p-5 bg-amber-950/50 border border-amber-600/60 rounded-2xl space-y-3 shadow-lg">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h2 className="text-sm font-bold text-amber-200">
                    Your teacher name is not yet visible on the plain link (Supabase blocked sync)
                  </h2>
                  <p className="text-xs text-amber-100/80 leading-relaxed">
                    Use <strong>Copy Student Link</strong> to send students a direct link where your name appears immediately, or run the <strong>Supabase SQL Setup</strong> once in your Supabase SQL Editor so the plain link also lists all teachers automatically.
                  </p>
                  {cloudSyncState.error && (
                    <p className="text-[11px] font-mono text-amber-300/90 bg-slate-950/70 border border-amber-800/50 rounded-lg px-2.5 py-1.5 break-all">
                      Supabase response: {cloudSyncState.error}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyStudentInviteLink}
                  className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedInviteLink ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Link2 className="w-3.5 h-3.5" />}
                  <span>{copiedInviteLink ? 'Copied!' : 'Copy Student Link'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopySqlScript}
                  className="px-3 py-2 bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedSql ? 'SQL Copied!' : 'Copy SQL Fix'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowSqlBox((prev) => !prev)}
                  className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl border border-slate-700 flex items-center gap-1.5 cursor-pointer"
                >
                  <Database className="w-3.5 h-3.5 text-sky-400" />
                  <span>{showSqlBox ? 'Hide SQL' : 'View SQL'}</span>
                </button>
                <button
                  type="button"
                  onClick={syncTeacherProfile}
                  className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry Sync</span>
                </button>
              </div>
            </div>

            {showSqlBox && (
              <div className="pt-2 border-t border-amber-800/40 space-y-2">
                <p className="text-[11px] text-amber-200">
                  Open <strong>Supabase Dashboard &rarr; SQL Editor &rarr; New Query</strong>, paste the script below, click <strong>Run</strong>, then click <strong>Retry Sync</strong>:
                </p>
                <pre className="p-3 bg-slate-950 border border-slate-800 rounded-xl text-[11px] font-mono text-indigo-200 overflow-x-auto max-h-52">
                  {SQL_SETUP_SCRIPT}
                </pre>
              </div>
            )}
          </div>
        )}

        {/* Metric Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="p-4 bg-slate-900 border border-slate-800 rounded-2xl shadow-sm space-y-1">
            <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
              <span>{activeView === 'archived' ? 'Archived Records' : 'Registered Students'}</span>
              <Users className="w-4 h-4 text-indigo-400" />
            </div>
            <p className="text-2xl sm:text-3xl font-black text-white">
              {activeView === 'archived' ? stats.total : scopedRegisteredCount}
            </p>
            <p className="text-[10px] text-slate-500 font-medium">
              {activeView === 'archived'
                ? 'Archived evaluation records'
                : `${stats.total} completed simulation${stats.total === 1 ? '' : 's'}`}
            </p>
          </div>

          <div className="p-4 bg-slate-900 border border-slate-800 rounded-2xl shadow-sm space-y-1">
            <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
              <span>Class Pass Rate</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            </div>
            <p className={`text-2xl sm:text-3xl font-black ${stats.passRate >= 75 ? 'text-emerald-400' : 'text-amber-400'}`}>
              {stats.passRate}%
            </p>
            <p className="text-[10px] text-slate-500 font-medium">
              {stats.passed} of {stats.total} passed (75% passing mark)
            </p>
          </div>

          <div className="p-4 bg-slate-900 border border-slate-800 rounded-2xl shadow-sm space-y-1">
            <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
              <span>Average Score</span>
              <Award className="w-4 h-4 text-sky-400" />
            </div>
            <p className="text-2xl sm:text-3xl font-black text-white">
              {stats.avgScore}%
            </p>
            <p className="text-[10px] text-slate-500 font-medium">
              {retryStats.retryingStudents > 0
                ? `${retryStats.retryingStudents} retried • ${retryStats.improvedStudents} improved`
                : 'Class mean percentage'}
            </p>
          </div>

          <div className="p-4 bg-slate-900 border border-slate-800 rounded-2xl shadow-sm space-y-1">
            <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
              <span>Retrying & Growth</span>
              <TrendingUp className="w-4 h-4 text-emerald-400" />
            </div>
            <p className="text-2xl sm:text-3xl font-black text-emerald-400">
              {retryStats.improvedStudents}
              <span className="text-sm font-bold text-slate-400 ml-1">/ {retryStats.retryingStudents}</span>
            </p>
            <p className="text-[10px] text-slate-500 font-medium">
              Improved on retry • {stats.honors} high honors (90%+)
            </p>
          </div>
        </div>

        {/* Filter & Controls Bar */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm space-y-3">
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {/* 1. Primary View Tabs: Student Accounts / Evaluation Scores / Archived */}
              <div className="flex flex-wrap bg-slate-950 p-1 rounded-xl border border-slate-800 shrink-0 gap-1">
                <button
                  type="button"
                  onClick={() => setActiveView('students')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeView === 'students'
                      ? 'bg-sky-600 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <IdCard className="w-3.5 h-3.5" />
                  <span>Student Accounts ({scopedRegisteredCount})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveView('gradebook')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeView === 'gradebook'
                      ? 'bg-indigo-600 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Evaluation Scores ({activeLogsCount})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveView('archived')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeView === 'archived'
                      ? 'bg-amber-600 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <FolderArchive className="w-3.5 h-3.5 text-amber-300" />
                  <span>Archived ({archivedLogsCount})</span>
                </button>
              </div>

              {/* 2. Scope Toggle: My Students vs All */}
              <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 shrink-0">
                <button
                  type="button"
                  onClick={() => setViewScope('my_students')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    viewScope === 'my_students'
                      ? 'bg-indigo-600 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  My Assigned
                </button>
                <button
                  type="button"
                  onClick={() => setViewScope('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    viewScope === 'all'
                      ? 'bg-indigo-600 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  All ({activeView === 'students' ? registeredStudents.length : logs.length})
                </button>
              </div>
            </div>

            {/* Search Input & Refresh */}
            <div className="flex items-center gap-2 flex-1 max-w-md">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search student LRN, name, section..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-8 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-all"
                />
                {searchTerm && (
                  <button
                    onClick={() => setSearchTerm('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Refresh Button */}
              <button
                onClick={loadData}
                disabled={isLoading}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl border border-slate-700 flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
                title="Refresh database records"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            </div>
          </div>

          {/* Secondary Filters */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80 text-xs">
            <span className="text-slate-500 font-semibold flex items-center gap-1">
              <Filter className="w-3 h-3" /> Filters:
            </span>

            {/* Section Filter */}
            <select
              value={selectedSection}
              onChange={(e) => setSelectedSection(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1 text-slate-300 text-xs focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">All Sections</option>
              {uniqueSections.map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>

            {/* Status Filter */}
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value as any)}
              className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1 text-slate-300 text-xs focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">All Statuses</option>
              <option value="PASS">Passed (75% and above)</option>
              <option value="FAIL">Needs Review (Below 75%)</option>
            </select>

            {/* OS Filter */}
            <select
              value={selectedOS}
              onChange={(e) => setSelectedOS(e.target.value as any)}
              className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1 text-slate-300 text-xs focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">All OS Targets</option>
              <option value="win10">Windows 10</option>
              <option value="win11">Windows 11</option>
              <option value="win7">Windows 7</option>
            </select>

            {/* Attempt / Progress Filter */}
            <select
              value={selectedAttemptFilter}
              onChange={(e) => setSelectedAttemptFilter(e.target.value as any)}
              className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1 text-slate-300 text-xs focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">All Progress</option>
              <option value="RETRIED">Retried (2+ Attempts)</option>
              <option value="IMPROVED">Improved Score</option>
              {activeView === 'students' && <option value="NOT_STARTED">Not Started Yet</option>}
            </select>

            <span className="ml-auto text-[11px] text-slate-400">
              {activeView === 'students' ? (
                <>
                  Showing <strong>{filteredRegisteredStudents.length}</strong> of {registeredStudents.length} registered accounts
                </>
              ) : (
                <>
                  Showing <strong>{filteredLogs.length}</strong> of {logs.length} results ({activeView.toUpperCase()})
                </>
              )}
            </span>
          </div>
        </div>

        {/* Main Data Table: Registered Student Accounts OR Evaluation Results */}
        {activeView === 'students' ? (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-950/80 border-b border-slate-800 text-slate-400 uppercase tracking-wider text-[11px]">
                    <th className="py-3.5 px-4 font-bold">LRN Number</th>
                    <th className="py-3.5 px-4 font-bold">Student Full Name</th>
                    <th className="py-3.5 px-4 font-bold">Year & Section</th>
                    <th className="py-3.5 px-4 font-bold">Attempts & Progression</th>
                    <th className="py-3.5 px-4 font-bold text-center">Best / Latest</th>
                    <th className="py-3.5 px-4 font-bold">Last Active</th>
                    <th className="py-3.5 px-4 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredRegisteredStudents.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 px-4 text-center">
                        <div className="max-w-md mx-auto space-y-3">
                          <div className="w-12 h-12 rounded-full bg-slate-800 flex items-center justify-center mx-auto text-slate-400">
                            <IdCard className="w-6 h-6 text-sky-400" />
                          </div>
                          <p className="text-sm font-bold text-white">
                            {viewScope === 'my_students'
                              ? `No registered student accounts match these filters for ${teacher.fullName}`
                              : 'No registered student accounts found yet'}
                          </p>
                          <p className="text-xs text-slate-400">
                            Share your <strong>Copy Student Link</strong> button above so students can register their 12-digit LRN under your name, then click <strong>Refresh</strong>.
                          </p>
                          {viewScope === 'my_students' && registeredStudents.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setViewScope('all');
                                setSelectedAttemptFilter('ALL');
                              }}
                              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
                            >
                              Show All Registered Students ({registeredStudents.length})
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredRegisteredStudents.map((student) => {
                      const progress = getStudentProgressSummary(student);
                      const { attempts, attemptCount, latestLog, bestLog, bestGain } = progress;
                      const displayTrail =
                        attempts.length <= 4
                          ? attempts
                          : [attempts[0], attempts[attempts.length - 2], attempts[attempts.length - 1]];

                      return (
                        <tr
                          key={student.id || student.lrn}
                          className={`hover:bg-slate-800/40 transition-colors ${latestLog ? 'cursor-pointer' : ''}`}
                          onClick={() => {
                            if (latestLog) setSelectedStudentDetail(latestLog);
                          }}
                        >
                          <td className="py-3.5 px-4 font-mono font-semibold text-slate-300">
                            <span className="px-2 py-1 bg-slate-950 rounded-lg border border-slate-800 text-[11px] inline-block">
                              {student.lrn}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 font-bold text-white">
                            <div>
                              <span>{student.name}</span>
                              {student.teacherName && viewScope === 'all' && (
                                <span className="block text-[10px] font-normal text-indigo-300/80">
                                  Teacher: {student.teacherName}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-slate-300">
                            {student.section || 'General'}
                          </td>
                          <td className="py-3.5 px-4">
                            {attemptCount === 0 ? (
                              <span className="px-2.5 py-1 bg-sky-950/60 text-sky-300 border border-sky-800/60 rounded-full font-semibold text-[10px] inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                <span>Registered • Not Started</span>
                              </span>
                            ) : (
                              <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="px-2 py-0.5 bg-slate-950 border border-slate-700 rounded text-[10px] font-bold text-slate-200 inline-flex items-center gap-1">
                                    <History className="w-3 h-3 text-indigo-400" />
                                    <span>
                                      {attemptCount} {attemptCount === 1 ? 'Attempt' : 'Attempts'}
                                    </span>
                                  </span>

                                  {bestGain !== null && (
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-0.5 border ${
                                        bestGain > 0
                                          ? 'bg-emerald-950/70 text-emerald-400 border-emerald-800/60'
                                          : bestGain < 0
                                          ? 'bg-rose-950/70 text-rose-400 border-rose-800/60'
                                          : 'bg-slate-900 text-slate-400 border-slate-700'
                                      }`}
                                    >
                                      {bestGain > 0 ? (
                                        <TrendingUp className="w-3 h-3" />
                                      ) : bestGain < 0 ? (
                                        <TrendingDown className="w-3 h-3" />
                                      ) : (
                                        <Minus className="w-3 h-3" />
                                      )}
                                      <span>{bestGain > 0 ? `+${bestGain}%` : `${bestGain}%`}</span>
                                    </span>
                                  )}
                                </div>

                                {attemptCount > 1 && (
                                  <div className="flex items-center flex-wrap gap-1 text-[10px] font-mono text-slate-300">
                                    {displayTrail.map((att, trailIdx) => (
                                      <React.Fragment key={getRecordKey(att) + trailIdx}>
                                        {trailIdx > 0 && (
                                          <ArrowRight className="w-2.5 h-2.5 text-slate-500 shrink-0" />
                                        )}
                                        {attempts.length > 4 && trailIdx === 1 && (
                                          <>
                                            <span className="text-slate-500">…</span>
                                            <ArrowRight className="w-2.5 h-2.5 text-slate-500 shrink-0" />
                                          </>
                                        )}
                                        <span
                                          className={`px-1.5 py-0.2 rounded ${
                                            att.passed
                                              ? 'bg-emerald-950/50 text-emerald-300'
                                              : 'bg-rose-950/50 text-rose-300'
                                          }`}
                                        >
                                          {att.percentage}%
                                        </span>
                                      </React.Fragment>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            {bestLog && latestLog ? (
                              <div className="space-y-1 inline-flex flex-col items-center">
                                <span
                                  className={`px-2.5 py-1 rounded-full font-bold text-[10px] inline-flex items-center gap-1 border ${
                                    bestLog.passed
                                      ? 'bg-emerald-950/70 text-emerald-400 border-emerald-800/60'
                                      : 'bg-rose-950/70 text-rose-400 border-rose-800/60'
                                  }`}
                                >
                                  {attemptCount > 1 ? (
                                    <Trophy className="w-3 h-3 text-amber-400" />
                                  ) : bestLog.passed ? (
                                    <CheckCircle2 className="w-3 h-3" />
                                  ) : (
                                    <XCircle className="w-3 h-3" />
                                  )}
                                  <span>
                                    {attemptCount > 1 ? `Best: ${bestLog.percentage}%` : `${bestLog.percentage}%`} •{' '}
                                    {bestLog.passed ? 'PASSED' : 'FAILED'}
                                  </span>
                                </span>
                                {attemptCount > 1 && latestLog.percentage !== bestLog.percentage && (
                                  <span className="text-[10px] text-slate-400 font-mono">
                                    Latest: {latestLog.percentage}%
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-500">—</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-slate-400 text-[11px]">
                            {latestLog
                              ? latestLog.timestamp
                              : student.createdAt
                              ? new Date(student.createdAt).toLocaleString()
                              : '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div
                              className="flex items-center justify-end gap-1.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {latestLog && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedStudentDetail(latestLog)}
                                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white rounded-lg text-xs font-semibold transition-all inline-flex items-center gap-1 cursor-pointer"
                                  title="View full attempt history and score progression"
                                >
                                  <span>{attemptCount > 1 ? `Progress (${attemptCount})` : 'Scorecard'}</span>
                                  <ChevronRight className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setStudentAccountToDelete(student)}
                                className="p-1.5 bg-slate-800 hover:bg-rose-600 text-rose-400 hover:text-white rounded-lg transition-all cursor-pointer"
                                title="Remove Student Account"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-950/80 border-b border-slate-800 text-slate-400 uppercase tracking-wider text-[11px]">
                  <th className="py-3.5 px-4 font-bold">LRN Number</th>
                  <th className="py-3.5 px-4 font-bold">Student Full Name</th>
                  <th className="py-3.5 px-4 font-bold">Year & Section</th>
                  <th className="py-3.5 px-4 font-bold">Assigned OS & Task</th>
                  <th className="py-3.5 px-4 font-bold text-center">Score</th>
                  <th className="py-3.5 px-4 font-bold text-center">Status</th>
                  <th className="py-3.5 px-4 font-bold">Date & Time</th>
                  <th className="py-3.5 px-4 font-bold text-right">Teacher Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 px-4 text-center">
                      <div className="max-w-md mx-auto space-y-3">
                        <div className="w-12 h-12 rounded-full bg-slate-800 flex items-center justify-center mx-auto text-slate-400">
                          {activeView === 'archived' ? <FolderArchive className="w-6 h-6 text-amber-400" /> : <Users className="w-6 h-6" />}
                        </div>
                        <p className="text-sm font-bold text-white">
                          {activeView === 'archived'
                            ? 'No archived student records found'
                            : `No completed simulations found for ${teacher.fullName}`}
                        </p>
                        <p className="text-xs text-slate-400">
                          {activeView === 'archived'
                            ? 'Archived student records will appear here when you click the Archive action on active students.'
                            : `Students who finish an OS installation task under "${teacher.fullName}" will appear here.`}
                        </p>
                        {activeView === 'gradebook' && scopedRegisteredCount > 0 && (
                          <button
                            type="button"
                            onClick={() => setActiveView('students')}
                            className="px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
                          >
                            View {scopedRegisteredCount} Registered Student Account{scopedRegisteredCount === 1 ? '' : 's'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((record, idx) => {
                    const attemptMeta = attemptMetaByKey.get(getRecordKey(record));
                    return (
                    <tr
                      key={getRecordKey(record) + '_' + idx}
                      className="hover:bg-slate-800/40 transition-colors group cursor-pointer"
                      onClick={() => setSelectedStudentDetail(record)}
                    >
                      {/* LRN Number */}
                      <td className="py-3.5 px-4 font-mono font-semibold text-slate-300">
                        <span className="px-2 py-1 bg-slate-950 rounded-lg border border-slate-800 text-[11px] inline-block">
                          {record.student.studentId || `LRN-${idx + 1}`}
                        </span>
                      </td>

                      {/* Student Name */}
                      <td className="py-3.5 px-4 font-bold text-white">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{record.student.name}</span>
                          {attemptMeta && attemptMeta.totalAttempts > 1 && (
                            <span className="text-[10px] bg-indigo-950/80 text-indigo-300 border border-indigo-800/60 px-1.5 py-0.2 rounded font-semibold">
                              Attempt #{attemptMeta.attemptNumber} of {attemptMeta.totalAttempts}
                            </span>
                          )}
                          {attemptMeta?.isBest && (
                            <span className="text-[10px] bg-amber-500/15 text-amber-300 border border-amber-500/30 px-1.5 py-0.2 rounded font-bold inline-flex items-center gap-0.5">
                              <Trophy className="w-2.5 h-2.5" />
                              <span>Best</span>
                            </span>
                          )}
                          {record.archived && (
                            <span className="text-[9px] bg-amber-950/80 text-amber-400 border border-amber-800/60 px-1.5 py-0.2 rounded uppercase font-bold">
                              ARCHIVED
                            </span>
                          )}
                          {record.percentage === 100 && !attemptMeta?.isBest && (
                            <span className="text-[10px] bg-amber-500/10 text-amber-400 border border-amber-500/20 px-1.5 py-0.2 rounded font-mono">
                              ★ 100%
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Year & Section */}
                      <td className="py-3.5 px-4 text-slate-300">
                        {record.student.section || 'General'}
                      </td>

                      {/* Assigned OS & Task */}
                      <td className="py-3.5 px-4">
                        <div className="space-y-0.5">
                          <span className="font-semibold text-sky-400 uppercase text-[10px] px-1.5 py-0.5 bg-sky-950/60 rounded border border-sky-800/60 inline-block">
                            {record.selectedOS}
                          </span>
                          <p className="text-[11px] text-slate-300 line-clamp-1 max-w-xs">
                            {record.task?.title || 'Custom Partitioning'}
                          </p>
                        </div>
                      </td>

                      {/* Score */}
                      <td className="py-3.5 px-4 text-center">
                        <div className="inline-block">
                          <div className="flex items-center justify-center gap-1">
                            <span className={`text-sm font-black ${record.passed ? 'text-emerald-400' : 'text-amber-400'}`}>
                              {record.percentage}%
                            </span>
                            {attemptMeta && attemptMeta.prevDelta !== null && (
                              <span
                                className={`text-[10px] font-bold px-1 py-0.2 rounded ${
                                  attemptMeta.prevDelta > 0
                                    ? 'bg-emerald-950/70 text-emerald-400'
                                    : attemptMeta.prevDelta < 0
                                    ? 'bg-rose-950/70 text-rose-400'
                                    : 'bg-slate-800 text-slate-400'
                                }`}
                                title={`Change from Attempt #${attemptMeta.attemptNumber - 1}`}
                              >
                                {attemptMeta.prevDelta > 0
                                  ? `+${attemptMeta.prevDelta}%`
                                  : `${attemptMeta.prevDelta}%`}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-slate-400 block font-mono">
                            {record.totalEarned}/{record.totalMax} pts
                          </span>
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4 text-center">
                        {record.passed ? (
                          <span className="px-2.5 py-1 bg-emerald-950/70 text-emerald-400 border border-emerald-800/60 rounded-full font-bold text-[10px] inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>PASSED</span>
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 bg-rose-950/70 text-rose-400 border border-rose-800/60 rounded-full font-bold text-[10px] inline-flex items-center gap-1">
                            <XCircle className="w-3 h-3" />
                            <span>FAILED</span>
                          </span>
                        )}
                      </td>

                      {/* Date & Time */}
                      <td className="py-3.5 px-4 text-slate-400 text-[11px]">
                        {record.timestamp}
                      </td>

                      {/* Teacher Actions (Scorecard, Archive, Delete) */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => setSelectedStudentDetail(record)}
                            className="px-2.5 py-1.5 bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white rounded-lg text-xs font-semibold transition-all inline-flex items-center gap-1 cursor-pointer"
                            title="View Detailed Scorecard"
                          >
                            <span>Scorecard</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>

                          {record.archived ? (
                            <button
                              type="button"
                              onClick={(e) => handleToggleArchive(record, e)}
                              className="p-1.5 bg-slate-800 hover:bg-amber-600 text-amber-400 hover:text-white rounded-lg transition-all cursor-pointer border border-amber-500/20"
                              title="Restore to Active Student List"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => handleToggleArchive(record, e)}
                              className="p-1.5 bg-slate-800 hover:bg-amber-600 text-slate-400 hover:text-white rounded-lg transition-all cursor-pointer"
                              title="Archive Student Record"
                            >
                              <FolderArchive className="w-3.5 h-3.5 text-amber-400" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setRecordToDelete(record);
                            }}
                            className="p-1.5 bg-slate-800 hover:bg-rose-600 text-rose-400 hover:text-white rounded-lg transition-all cursor-pointer"
                            title="Permanently Delete Student Record"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
        )}
      </main>

      {/* DETAILED STUDENT SCORECARD & PROGRESS HISTORY MODAL */}
      {selectedStudentDetail && (() => {
        const activeHistory = getAttemptsForStudent(selectedStudentDetail.student);
        const selectedKey = getRecordKey(selectedStudentDetail);
        const history = activeHistory.some((a) => getRecordKey(a) === selectedKey)
          ? activeHistory
          : [...activeHistory, selectedStudentDetail];
        const currentAttemptIdx = Math.max(
          0,
          history.findIndex((a) => getRecordKey(a) === selectedKey)
        );
        const firstAttempt = history[0];
        const bestAttempt = history.reduce(
          (best, item) => (item.percentage >= best.percentage ? item : best),
          history[0]
        );
        const netChange =
          history.length > 1 ? selectedStudentDetail.percentage - firstAttempt.percentage : null;

        // Compare criteria fixed vs Attempt #1 when viewing a retry
        const fixedCriteria =
          currentAttemptIdx > 0 &&
          firstAttempt?.scoreDetails?.length > 0 &&
          selectedStudentDetail.scoreDetails?.length > 0
            ? selectedStudentDetail.scoreDetails.filter((item) => {
                if (!item.passed) return false;
                const firstItem = firstAttempt.scoreDetails.find((f) => f.item === item.item);
                return Boolean(firstItem && !firstItem.passed);
              })
            : [];

        return (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl max-w-3xl w-full shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="bg-slate-950 px-6 py-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-400">
                  DepEd QC Student Evaluation Scorecard & Progress Tracker
                </span>
                <h3 className="text-base font-extrabold text-white flex flex-wrap items-center gap-2">
                  <span>{selectedStudentDetail.student.name}</span>
                  {history.length > 1 && (
                    <span className="text-[10px] bg-indigo-950/80 text-indigo-300 border border-indigo-700/60 px-2 py-0.5 rounded-full font-bold">
                      Viewing Attempt #{currentAttemptIdx + 1} of {history.length}
                    </span>
                  )}
                  {selectedStudentDetail.archived && (
                    <span className="text-[9px] bg-amber-950/80 text-amber-400 border border-amber-800 px-1.5 py-0.2 rounded font-bold">
                      ARCHIVED
                    </span>
                  )}
                </h3>
              </div>
              <button
                onClick={() => setSelectedStudentDetail(null)}
                className="p-1.5 hover:bg-rose-500 rounded-xl text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
              {/* Student Summary Card */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 bg-slate-950 rounded-2xl border border-slate-800">
                <div>
                  <span className="text-slate-500 text-[10px] font-bold uppercase">LRN Number</span>
                  <p className="font-mono font-bold text-slate-200">
                    {selectedStudentDetail.student.studentId || 'N/A'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] font-bold uppercase">Year & Section</span>
                  <p className="font-bold text-slate-200">
                    {selectedStudentDetail.student.section || 'General'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] font-bold uppercase">Best Score ({history.length} {history.length === 1 ? 'try' : 'tries'})</span>
                  <p className="font-black text-sm text-amber-400 flex items-center gap-1">
                    <Trophy className="w-3.5 h-3.5" />
                    <span>{bestAttempt.percentage}%</span>
                  </p>
                </div>
                <div>
                  <span className="text-slate-500 text-[10px] font-bold uppercase">Selected Attempt</span>
                  <p className={`font-black text-sm ${selectedStudentDetail.passed ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {selectedStudentDetail.percentage}% ({selectedStudentDetail.grade})
                  </p>
                </div>
              </div>

              {/* Retry Progress & Attempt Timeline */}
              {history.length > 1 && (
                <div className="p-4 bg-slate-950/90 border border-indigo-900/60 rounded-2xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <History className="w-4 h-4 text-indigo-400" />
                      <span className="text-xs font-bold text-white uppercase tracking-wider">
                        Retry Progress Timeline ({history.length} Attempts)
                      </span>
                    </div>
                    {netChange !== null && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 border ${
                          netChange > 0
                            ? 'bg-emerald-950/70 text-emerald-400 border-emerald-800/60'
                            : netChange < 0
                            ? 'bg-rose-950/70 text-rose-400 border-rose-800/60'
                            : 'bg-slate-900 text-slate-300 border-slate-700'
                        }`}
                      >
                        {netChange > 0 ? (
                          <TrendingUp className="w-3.5 h-3.5" />
                        ) : netChange < 0 ? (
                          <TrendingDown className="w-3.5 h-3.5" />
                        ) : (
                          <Minus className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {netChange > 0 ? `+${netChange}%` : `${netChange}%`} vs Attempt #1 ({firstAttempt.percentage}%)
                        </span>
                      </span>
                    )}
                  </div>

                  {/* Clickable Attempt Bars */}
                  <div className="flex items-end gap-2 overflow-x-auto pb-1 pt-2">
                    {history.map((att, idx) => {
                      const isSelected = getRecordKey(att) === selectedKey;
                      const isBestBar = getRecordKey(att) === getRecordKey(bestAttempt);
                      const prevDelta = idx > 0 ? att.percentage - history[idx - 1].percentage : null;

                      return (
                        <button
                          key={getRecordKey(att) + '_' + idx}
                          type="button"
                          onClick={() => setSelectedStudentDetail(att)}
                          className={`flex-1 min-w-[92px] p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                            isSelected
                              ? 'bg-indigo-950/70 border-indigo-400 ring-1 ring-indigo-400/60 shadow-md'
                              : 'bg-slate-900/90 border-slate-800 hover:border-slate-600'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10px] font-bold text-slate-300">#{idx + 1}</span>
                            {isBestBar && (
                              <span className="text-[9px] font-bold text-amber-300 flex items-center gap-0.5">
                                <Trophy className="w-2.5 h-2.5" /> Best
                              </span>
                            )}
                          </div>

                          {/* Visual vertical progress bar */}
                          <div className="h-14 w-full bg-slate-950 rounded-lg border border-slate-800/80 flex items-end p-1">
                            <div
                              className={`w-full rounded transition-all ${
                                att.passed ? 'bg-emerald-500' : 'bg-amber-500'
                              }`}
                              style={{ height: `${Math.max(12, att.percentage)}%` }}
                            />
                          </div>

                          <div className="space-y-0.5">
                            <div className="flex items-center justify-between">
                              <span className={`font-black text-xs ${att.passed ? 'text-emerald-400' : 'text-amber-400'}`}>
                                {att.percentage}%
                              </span>
                              {prevDelta !== null && (
                                <span
                                  className={`text-[9px] font-bold ${
                                    prevDelta > 0
                                      ? 'text-emerald-400'
                                      : prevDelta < 0
                                      ? 'text-rose-400'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  {prevDelta > 0 ? `+${prevDelta}%` : `${prevDelta}%`}
                                </span>
                              )}
                            </div>
                            <span className="block text-[9px] text-slate-400 uppercase font-mono">
                              {att.selectedOS} • {att.timestamp.split(',')[0]}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Highlight criteria newly fixed since Attempt #1 */}
                  {fixedCriteria.length > 0 && (
                    <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wide">
                        Fixed since Attempt #1:
                      </span>
                      {fixedCriteria.map((fc, i) => (
                        <span
                          key={i}
                          className="px-2 py-0.5 bg-emerald-950/60 border border-emerald-800/60 text-emerald-300 rounded-md text-[10px] font-semibold"
                        >
                          ✓ {fc.item}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Task Details */}
              <div className="p-3 bg-indigo-950/30 border border-indigo-900/50 rounded-xl space-y-1">
                <span className="text-[10px] font-bold uppercase text-indigo-300">
                  Assigned Operating System Task:
                </span>
                <p className="font-semibold text-slate-200">{selectedStudentDetail.task?.title}</p>
                <p className="text-[11px] text-slate-400">{selectedStudentDetail.task?.description}</p>
              </div>

              {/* Detailed Rubric Breakdown */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-white uppercase tracking-wider block">
                  Criterion-by-Criterion Evaluation (100 Points Total)
                </span>

                <div className="space-y-2">
                  {selectedStudentDetail.scoreDetails && selectedStudentDetail.scoreDetails.length > 0 ? (
                    selectedStudentDetail.scoreDetails.map((item, idx) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-xl border flex items-start justify-between gap-3 ${
                          item.passed
                            ? 'bg-emerald-950/20 border-emerald-800/40 text-slate-200'
                            : 'bg-rose-950/20 border-rose-800/40 text-slate-300'
                        }`}
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5 font-bold text-xs">
                            {item.passed ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                            ) : (
                              <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                            )}
                            <span className="text-white">{item.item}</span>
                            <span className="text-[10px] text-slate-400">({item.category})</span>
                          </div>
                          <p className="text-[11px] text-slate-400 pl-5">{item.feedback}</p>
                        </div>
                        <span className={`font-bold font-mono shrink-0 ${item.passed ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {item.earned}/{item.max} pts
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="text-slate-500 text-xs italic">
                      No itemized rubric breakdown recorded for this submission.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Modal Footer with Archive & Delete Actions */}
            <div className="bg-slate-950 px-6 py-3.5 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">
                Submitted: {selectedStudentDetail.timestamp}
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleArchive(selectedStudentDetail)}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-amber-600 text-amber-300 hover:text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  {selectedStudentDetail.archived ? (
                    <>
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Restore to Active</span>
                    </>
                  ) : (
                    <>
                      <FolderArchive className="w-3.5 h-3.5" />
                      <span>Archive Record</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const sel = selectedStudentDetail;
                    setSelectedStudentDetail(null);
                    setRecordToDelete(sel);
                  }}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-rose-600 text-rose-400 hover:text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Student</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedStudentDetail(null)}
                  className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl text-xs transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* DELETE CONFIRMATION MODAL */}
      {recordToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-slate-900 border border-rose-800/80 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-5">
            <div className="flex items-center gap-3 text-rose-400">
              <div className="w-10 h-10 rounded-2xl bg-rose-950 border border-rose-800 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-rose-400" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-white">Delete Student Record</h3>
                <p className="text-xs text-rose-300 font-medium">Permanent Action Warning</p>
              </div>
            </div>

            <div className="p-4 bg-slate-950 rounded-2xl border border-slate-800 text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-400 font-semibold">Student Name:</span>
                <span className="font-bold text-white">{recordToDelete.student.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-semibold">LRN Number:</span>
                <span className="font-mono text-slate-200">{recordToDelete.student.studentId || 'N/A'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-semibold">Year & Section:</span>
                <span className="text-slate-300">{recordToDelete.student.section || 'General'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-semibold">Evaluation Grade:</span>
                <span className={`font-bold ${recordToDelete.passed ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {recordToDelete.percentage}% ({recordToDelete.passed ? 'Passed' : 'Needs Work'})
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Are you sure you want to permanently delete this student's assessment record and registration from your gradebook? This action cannot be undone.
            </p>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setRecordToDelete(null)}
                className="flex-1 py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 px-4 bg-gradient-to-r from-rose-600 to-red-700 hover:from-rose-500 hover:to-red-600 text-white font-bold text-xs rounded-xl shadow-lg shadow-rose-600/20 transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Permanently Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE STUDENT ACCOUNT CONFIRMATION MODAL */}
      {studentAccountToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-slate-900 border border-rose-800/80 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-5">
            <div className="flex items-center gap-3 text-rose-400">
              <div className="w-10 h-10 rounded-2xl bg-rose-950 border border-rose-800 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-rose-400" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-white">Remove Student Account</h3>
                <p className="text-xs text-rose-300 font-medium">Registered LRN Account</p>
              </div>
            </div>

            <div className="p-4 bg-slate-950 rounded-2xl border border-slate-800 text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-400 font-semibold">Student Name:</span>
                <span className="font-bold text-white">{studentAccountToDelete.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-semibold">LRN Number:</span>
                <span className="font-mono text-slate-200">{studentAccountToDelete.lrn}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400 font-semibold">Year & Section:</span>
                <span className="text-slate-300">{studentAccountToDelete.section || 'General'}</span>
              </div>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Remove this registered student account from your class list? The student can re-register with their LRN anytime if needed.
            </p>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStudentAccountToDelete(null)}
                className="flex-1 py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs rounded-xl transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteStudentAccount}
                className="flex-1 py-2.5 px-4 bg-gradient-to-r from-rose-600 to-red-700 hover:from-rose-500 hover:to-red-600 text-white font-bold text-xs rounded-xl shadow-lg shadow-rose-600/20 transition-all cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove Account</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FLOATING TOAST NOTIFICATION */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 border border-indigo-500/50 text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center gap-3 animate-in slide-in-from-bottom-5">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span className="text-xs font-semibold">{toastMessage}</span>
          <button onClick={() => setToastMessage(null)} className="text-slate-400 hover:text-white cursor-pointer ml-2">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Footer */}
      <footer className="border-t border-slate-800/80 py-4 px-6 text-center text-xs text-slate-500">
        <p>DepEd Quezon City • Senior High School TVL Track • Assessment Records</p>
      </footer>
    </div>
  );
};
