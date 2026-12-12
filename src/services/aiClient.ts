import type {
  ExamQuestion,
  ExtractedTable,
  KnowledgeDocumentRecord,
  KnowledgeMap,
  MatrixRow,
  ParsedMatrix,
  QualityAuditReport,
  ReadingPassage,
} from '../types';

export interface AiStatusResponse {
  configured: boolean;
  defaultModel: string;
  supportedModels: string[];
}

export interface AiTestResponse {
  ok: boolean;
  model?: string;
  latencyMs?: number;
  message?: string;
  error?: string;
}

async function postJson<T>(url: string, payload: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Yêu cầu thất bại (${res.status}).`);
  }
  return data as T;
}

export async function fetchAiStatus(): Promise<AiStatusResponse> {
  const res = await fetch('/api/ai/status');
  if (!res.ok) {
    return { configured: false, defaultModel: 'gemini-4-hydrogen', supportedModels: [] };
  }
  return (await res.json()) as AiStatusResponse;
}

export async function testAiConnection(model: string): Promise<AiTestResponse> {
  const res = await fetch('/api/ai/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model }),
  });
  return (await res.json()) as AiTestResponse;
}

export async function extractPdfWithGemini(params: {
  fileName: string;
  base64Data: string;
  model: string;
}): Promise<{
  readable: boolean;
  note?: string;
  pages: Array<{ pageNumber: number; title?: string; text: string }>;
}> {
  return postJson('/api/ai/extract-pdf', {
    fileName: params.fileName,
    base64Data: params.base64Data,
    mimeType: 'application/pdf',
    model: params.model,
  });
}

export async function analyzeMatrixWithAi(params: {
  fileName: string;
  rawText: string;
  tables: ExtractedTable[];
  model: string;
}): Promise<ParsedMatrix> {
  const result = await postJson<{
    subject: string;
    grade: string;
    title: string;
    totalQuestions: number;
    totalPoints: number;
    aiWarnings: string[];
    rows: Array<Omit<MatrixRow, 'id'>>;
  }>('/api/ai/analyze-matrix', params);

  const rows: MatrixRow[] = (result.rows ?? []).map((r, idx) => ({
    id: `row_${Date.now()}_${idx}`,
    topic: r.topic || `Chủ đề ${idx + 1}`,
    knowledgeContent: r.knowledgeContent || '',
    learningOutcome: r.learningOutcome || '',
    level1Count: Number(r.level1Count) || 0,
    level2Count: Number(r.level2Count) || 0,
    level3Count: Number(r.level3Count) || 0,
    questionTypes: r.questionTypes || '',
    totalCount: Number(r.totalCount) || 0,
    totalPoints: Number(r.totalPoints) || 0,
  }));

  return {
    subject: result.subject || 'Tiếng Việt',
    grade: result.grade || 'Lớp 5',
    title: result.title || params.fileName.replace(/\.docx$/i, ''),
    rows,
    totalQuestions: Number(result.totalQuestions) || rows.reduce((s, r) => s + r.totalCount, 0),
    totalPoints: Number(result.totalPoints) || rows.reduce((s, r) => s + r.totalPoints, 0),
    aiWarnings: Array.isArray(result.aiWarnings) ? result.aiWarnings : [],
    analyzedAt: Date.now(),
  };
}

export async function buildKnowledgeMapWithAi(params: {
  matrix: ParsedMatrix;
  documents: KnowledgeDocumentRecord[];
  model: string;
}): Promise<KnowledgeMap> {
  const readyDocs = params.documents.filter((d) => d.status === 'ready' && d.chunks.length > 0);
  const compactDocs = readyDocs.map((d) => ({
    id: d.id,
    fileName: d.fileName,
    category: d.category,
    chunks: d.chunks,
  }));

  const res = await postJson<{
    readingPassages: Array<Omit<ReadingPassage, 'id'>>;
    knowledgeUnits: Array<{ topic: string; summary: string; sourceDocName: string; location: string }>;
    missingMaterials: string[];
  }>('/api/ai/build-knowledge-map', {
    matrix: params.matrix,
    documents: compactDocs,
    model: params.model,
  });

  return {
    builtAt: Date.now(),
    readingPassages: (res.readingPassages ?? []).map((p, idx) => ({
      id: `passage_${Date.now()}_${idx}`,
      ...p,
    })),
    knowledgeUnits: res.knowledgeUnits ?? [],
    missingMaterials: res.missingMaterials ?? [],
  };
}

export async function generateExamBatchWithAi(params: {
  matrixTitle: string;
  batchRows: MatrixRow[];
  startOrder: number;
  existingQuestionsSummary: string;
  readingPassages: ReadingPassage[];
  documentExcerpts: string;
  model: string;
}): Promise<ExamQuestion[]> {
  const res = await postJson<{
    questions: Array<Omit<ExamQuestion, 'id' | 'approved'>>;
  }>('/api/ai/generate-exam-batch', params);

  return (res.questions ?? []).map((q, idx) => ({
    ...q,
    id: `q_${Date.now()}_${params.startOrder + idx}_${Math.random().toString(36).slice(2, 6)}`,
    order: params.startOrder + idx,
    approved: false,
    teacherEdited: false,
  }));
}

export async function regenerateQuestionWithAi(params: {
  question: ExamQuestion;
  matrixRow?: MatrixRow;
  readingPassages: ReadingPassage[];
  documentExcerpts: string;
  instruction?: string;
  model: string;
}): Promise<Partial<ExamQuestion>> {
  return postJson('/api/ai/regenerate-question', params);
}

export async function auditExamWithAi(params: {
  matrix: ParsedMatrix;
  questions: ExamQuestion[];
  readingPassages: Array<{ title: string; sourceDocName: string }>;
  model: string;
}): Promise<QualityAuditReport> {
  const res = await postJson<{
    summary: string;
    flaggedQuestionIds: string[];
    criteria: QualityAuditReport['criteria'];
  }>('/api/ai/audit-exam', params);

  return {
    auditedAt: Date.now(),
    summary: res.summary,
    flaggedQuestionIds: res.flaggedQuestionIds ?? [],
    criteria: res.criteria ?? [],
  };
}
