import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type BankQuestionRecord,
  type ExamRecord,
  type HistoryRecord,
  type KnowledgeDocumentRecord,
  type MatrixFileRecord,
} from '../types';

interface AppDBSchema extends DBSchema {
  matrices: {
    key: string;
    value: MatrixFileRecord;
    indexes: { 'by-uploadedAt': number };
  };
  documents: {
    key: string;
    value: KnowledgeDocumentRecord;
    indexes: { 'by-uploadedAt': number; 'by-category': string };
  };
  exams: {
    key: string;
    value: ExamRecord;
    indexes: { 'by-createdAt': number };
  };
  questionBank: {
    key: string;
    value: BankQuestionRecord;
    indexes: { 'by-savedAt': number; 'by-topic': string };
  };
  history: {
    key: string;
    value: HistoryRecord;
    indexes: { 'by-createdAt': number };
  };
  settings: {
    key: string;
    value: AppSettings;
  };
}

const DB_NAME = 'tv5_ai_exam_assistant_db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<AppDBSchema>> | null = null;

export function getDb(): Promise<IDBPDatabase<AppDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<AppDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('matrices')) {
          const store = db.createObjectStore('matrices', { keyPath: 'id' });
          store.createIndex('by-uploadedAt', 'uploadedAt');
        }
        if (!db.objectStoreNames.contains('documents')) {
          const store = db.createObjectStore('documents', { keyPath: 'id' });
          store.createIndex('by-uploadedAt', 'uploadedAt');
          store.createIndex('by-category', 'category');
        }
        if (!db.objectStoreNames.contains('exams')) {
          const store = db.createObjectStore('exams', { keyPath: 'id' });
          store.createIndex('by-createdAt', 'createdAt');
        }
        if (!db.objectStoreNames.contains('questionBank')) {
          const store = db.createObjectStore('questionBank', { keyPath: 'id' });
          store.createIndex('by-savedAt', 'savedAt');
          store.createIndex('by-topic', 'topic');
        }
        if (!db.objectStoreNames.contains('history')) {
          const store = db.createObjectStore('history', { keyPath: 'id' });
          store.createIndex('by-createdAt', 'createdAt');
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

// Matrices
export async function getAllMatrices(): Promise<MatrixFileRecord[]> {
  const db = await getDb();
  const list = await db.getAll('matrices');
  return list.sort((a, b) => b.uploadedAt - a.uploadedAt);
}

export async function saveMatrix(matrix: MatrixFileRecord): Promise<void> {
  const db = await getDb();
  await db.put('matrices', matrix);
}

export async function deleteMatrix(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('matrices', id);
}

// Documents
export async function getAllDocuments(): Promise<KnowledgeDocumentRecord[]> {
  const db = await getDb();
  const list = await db.getAll('documents');
  return list.sort((a, b) => b.uploadedAt - a.uploadedAt);
}

export async function saveDocument(doc: KnowledgeDocumentRecord): Promise<void> {
  const db = await getDb();
  await db.put('documents', doc);
}

export async function deleteDocument(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('documents', id);
}

// Exams & History
export async function getAllExams(): Promise<ExamRecord[]> {
  const db = await getDb();
  const list = await db.getAll('exams');
  return list.sort((a, b) => b.createdAt - a.createdAt);
}

export async function getExamById(id: string): Promise<ExamRecord | undefined> {
  const db = await getDb();
  return db.get('exams', id);
}

export async function saveExam(exam: ExamRecord): Promise<void> {
  const db = await getDb();
  await db.put('exams', exam);
  const historyItem: HistoryRecord = {
    id: `hist_${exam.id}`,
    examId: exam.id,
    title: exam.title,
    createdAt: exam.createdAt,
    matrixName: exam.matrixName,
    documentNames: exam.documentNames,
    totalQuestions: exam.totalQuestions,
    totalPoints: exam.totalPoints,
    isFullyApproved: exam.isFullyApproved,
  };
  await db.put('history', historyItem);
}

export async function deleteExam(examId: string): Promise<void> {
  const db = await getDb();
  await db.delete('exams', examId);
  await db.delete('history', `hist_${examId}`);
}

export async function getAllHistory(): Promise<HistoryRecord[]> {
  const db = await getDb();
  const list = await db.getAll('history');
  return list.sort((a, b) => b.createdAt - a.createdAt);
}

// Question Bank
export async function getAllBankQuestions(): Promise<BankQuestionRecord[]> {
  const db = await getDb();
  const list = await db.getAll('questionBank');
  return list.sort((a, b) => b.savedAt - a.savedAt);
}

export async function saveBankQuestion(q: BankQuestionRecord): Promise<void> {
  const db = await getDb();
  await db.put('questionBank', q);
}

export async function saveManyBankQuestions(questions: BankQuestionRecord[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('questionBank', 'readwrite');
  for (const q of questions) {
    await tx.store.put(q);
  }
  await tx.done;
}

export async function deleteBankQuestion(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('questionBank', id);
}

// Settings
export async function getSettings(): Promise<AppSettings> {
  const db = await getDb();
  const stored = await db.get('settings', 'default');
  return stored ? { ...DEFAULT_SETTINGS, ...stored } : DEFAULT_SETTINGS;
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await getDb();
  await db.put('settings', { ...settings, id: 'default' });
}

// Storage quota check
export async function getStorageQuotaInfo(): Promise<{
  usageBytes: number;
  quotaBytes: number;
  percentUsed: number;
  nearLimit: boolean;
}> {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
    try {
      const est = await navigator.storage.estimate();
      const usageBytes = est.usage ?? 0;
      const quotaBytes = est.quota ?? 0;
      const percentUsed = quotaBytes > 0 ? Math.round((usageBytes / quotaBytes) * 1000) / 10 : 0;
      return {
        usageBytes,
        quotaBytes,
        percentUsed,
        nearLimit: percentUsed >= 80,
      };
    } catch {
      return { usageBytes: 0, quotaBytes: 0, percentUsed: 0, nearLimit: false };
    }
  }
  return { usageBytes: 0, quotaBytes: 0, percentUsed: 0, nearLimit: false };
}

export async function clearAllStores(): Promise<void> {
  const db = await getDb();
  const stores: Array<'matrices' | 'documents' | 'exams' | 'questionBank' | 'history'> = [
    'matrices',
    'documents',
    'exams',
    'questionBank',
    'history',
  ];
  for (const s of stores) {
    await db.clear(s);
  }
}
