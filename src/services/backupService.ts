import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import {
  clearAllStores,
  getAllBankQuestions,
  getAllDocuments,
  getAllExams,
  getAllHistory,
  getAllMatrices,
  getDb,
  getSettings,
  saveSettings,
} from './db';
import type {
  AppSettings,
  BankQuestionRecord,
  ExamRecord,
  HistoryRecord,
  KnowledgeDocumentRecord,
  MatrixFileRecord,
} from '../types';

export interface BackupPayload {
  schemaVersion: 1;
  exportedAt: number;
  appName: string;
  matrices: Array<Omit<MatrixFileRecord, 'rawData'> & { zipBinaryPath?: string }>;
  documents: Array<Omit<KnowledgeDocumentRecord, 'rawData'> & { zipBinaryPath?: string }>;
  exams: ExamRecord[];
  questionBank: BankQuestionRecord[];
  history: HistoryRecord[];
  settings: AppSettings;
}

export interface BackupPreview {
  exportedAt: number;
  matrixCount: number;
  documentCount: number;
  examCount: number;
  bankQuestionCount: number;
  payload: BackupPayload;
  binaryMap: Map<string, ArrayBuffer>;
}

export async function exportFullBackupZip(): Promise<void> {
  const [matrices, documents, exams, questionBank, history, settings] = await Promise.all([
    getAllMatrices(),
    getAllDocuments(),
    getAllExams(),
    getAllBankQuestions(),
    getAllHistory(),
    getSettings(),
  ]);

  const zip = new JSZip();
  const filesFolder = zip.folder('original_files');

  const serialMatrices = matrices.map((m) => {
    const { rawData, ...rest } = m;
    if (rawData && filesFolder) {
      const binPath = `original_files/matrix_${m.id}.docx`;
      filesFolder.file(`matrix_${m.id}.docx`, rawData);
      return { ...rest, zipBinaryPath: binPath };
    }
    return rest;
  });

  const serialDocs = documents.map((d) => {
    const { rawData, ...rest } = d;
    if (rawData && filesFolder) {
      const binPath = `original_files/doc_${d.id}.${d.fileType}`;
      filesFolder.file(`doc_${d.id}.${d.fileType}`, rawData);
      return { ...rest, zipBinaryPath: binPath };
    }
    return rest;
  });

  const payload: BackupPayload = {
    schemaVersion: 1,
    exportedAt: Date.now(),
    appName: 'TroLyAI_TiengVietLop5',
    matrices: serialMatrices,
    documents: serialDocs,
    exams,
    questionBank,
    history,
    settings,
  };

  zip.file('backup_data.json', JSON.stringify(payload, null, 2));
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const dateStr = new Date().toISOString().slice(0, 10);
  saveAs(blob, `SaoLuu_TiengVietLop5_${dateStr}.zip`);
}

export async function exportFullBackupJson(): Promise<void> {
  const [matrices, documents, exams, questionBank, history, settings] = await Promise.all([
    getAllMatrices(),
    getAllDocuments(),
    getAllExams(),
    getAllBankQuestions(),
    getAllHistory(),
    getSettings(),
  ]);

  const payload: BackupPayload = {
    schemaVersion: 1,
    exportedAt: Date.now(),
    appName: 'TroLyAI_TiengVietLop5',
    matrices: matrices.map(({ rawData: _r, ...rest }) => rest),
    documents: documents.map(({ rawData: _r, ...rest }) => rest),
    exams,
    questionBank,
    history,
    settings,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const dateStr = new Date().toISOString().slice(0, 10);
  saveAs(blob, `SaoLuu_TiengVietLop5_${dateStr}.json`);
}

export async function inspectBackupFile(file: File): Promise<BackupPreview> {
  const binaryMap = new Map<string, ArrayBuffer>();
  let rawJson = '';

  if (file.name.toLowerCase().endsWith('.zip')) {
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const dataFile = zip.file('backup_data.json');
    if (!dataFile) {
      throw new Error('Tệp ZIP không hợp lệ: thiếu tệp backup_data.json.');
    }
    rawJson = await dataFile.async('string');

    for (const [relativePath, zipEntry] of Object.entries(zip.files)) {
      if (!zipEntry.dir && relativePath.startsWith('original_files/')) {
        const buf = await zipEntry.async('arraybuffer');
        binaryMap.set(relativePath, buf);
      }
    }
  } else if (file.name.toLowerCase().endsWith('.json')) {
    rawJson = await file.text();
  } else {
    throw new Error('Chỉ hỗ trợ khôi phục từ tệp sao lưu .zip hoặc .json.');
  }

  let parsed: BackupPayload;
  try {
    parsed = JSON.parse(rawJson) as BackupPayload;
  } catch {
    throw new Error('Dữ liệu JSON trong tệp sao lưu bị hỏng hoặc không đúng định dạng.');
  }

  if (
    !parsed ||
    parsed.schemaVersion !== 1 ||
    !Array.isArray(parsed.matrices) ||
    !Array.isArray(parsed.documents) ||
    !Array.isArray(parsed.exams) ||
    !Array.isArray(parsed.questionBank)
  ) {
    throw new Error('Tệp sao lưu không đúng cấu trúc của ứng dụng Trợ lý AI Tiếng Việt lớp 5.');
  }

  return {
    exportedAt: parsed.exportedAt || Date.now(),
    matrixCount: parsed.matrices.length,
    documentCount: parsed.documents.length,
    examCount: parsed.exams.length,
    bankQuestionCount: parsed.questionBank.length,
    payload: parsed,
    binaryMap,
  };
}

export async function applyBackupRestore(preview: BackupPreview): Promise<void> {
  const { payload, binaryMap } = preview;
  await clearAllStores();

  const db = await getDb();

  const txMatrices = db.transaction('matrices', 'readwrite');
  for (const m of payload.matrices) {
    const { zipBinaryPath, ...rest } = m;
    const rawData = zipBinaryPath ? binaryMap.get(zipBinaryPath) : undefined;
    await txMatrices.store.put({ ...rest, rawData });
  }
  await txMatrices.done;

  const txDocs = db.transaction('documents', 'readwrite');
  for (const d of payload.documents) {
    const { zipBinaryPath, ...rest } = d;
    const rawData = zipBinaryPath ? binaryMap.get(zipBinaryPath) : undefined;
    await txDocs.store.put({ ...rest, rawData });
  }
  await txDocs.done;

  const txExams = db.transaction('exams', 'readwrite');
  for (const e of payload.exams) {
    await txExams.store.put(e);
  }
  await txExams.done;

  const txBank = db.transaction('questionBank', 'readwrite');
  for (const q of payload.questionBank) {
    await txBank.store.put(q);
  }
  await txBank.done;

  const txHistory = db.transaction('history', 'readwrite');
  for (const h of payload.history ?? []) {
    await txHistory.store.put(h);
  }
  await txHistory.done;

  if (payload.settings) {
    await saveSettings(payload.settings);
  }
}
