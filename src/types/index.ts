export type DocumentCategory =
  | 'sgk'
  | 'on_tap'
  | 'phieu_bai_tap'
  | 'doc_hieu'
  | 'tham_khao'
  | 'gdpt_2018';

export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  sgk: 'Sách giáo khoa Tiếng Việt lớp 5',
  on_tap: 'Tài liệu ôn tập',
  phieu_bai_tap: 'Phiếu bài tập',
  doc_hieu: 'Văn bản đọc hiểu',
  tham_khao: 'Tài liệu tham khảo',
  gdpt_2018: 'Tài liệu yêu cầu cần đạt GDPT 2018',
};

export interface ExtractedTable {
  rows: string[][];
  rowCount: number;
  colCount: number;
  hasMergedCells: boolean;
}

export interface MatrixRow {
  id: string;
  topic: string;
  knowledgeContent: string;
  learningOutcome: string;
  level1Count: number;
  level2Count: number;
  level3Count: number;
  questionTypes: string;
  totalCount: number;
  totalPoints: number;
}

export interface ParsedMatrix {
  subject: string;
  grade: string;
  title: string;
  rows: MatrixRow[];
  totalQuestions: number;
  totalPoints: number;
  aiWarnings: string[];
  analyzedAt: number;
}

export interface MatrixFileRecord {
  id: string;
  fileName: string;
  fileSize: number;
  uploadedAt: number;
  rawText: string;
  htmlPreview: string;
  tables: ExtractedTable[];
  rawData?: ArrayBuffer;
  parsedMatrix?: ParsedMatrix;
  confirmed: boolean;
  confirmedAt?: number;
}

export interface KnowledgeDocumentChunk {
  id: string;
  index: number;
  pageNumber?: number;
  title?: string;
  content: string;
}

export type DocumentReadStatus = 'reading' | 'ready' | 'needs_ocr' | 'error';

export interface KnowledgeDocumentRecord {
  id: string;
  fileName: string;
  fileType: 'docx' | 'pdf';
  fileSize: number;
  category: DocumentCategory;
  uploadedAt: number;
  status: DocumentReadStatus;
  statusMessage: string;
  pageCount?: number;
  charCount: number;
  isScanned?: boolean;
  chunks: KnowledgeDocumentChunk[];
  rawData?: ArrayBuffer;
}

export interface ReadingPassage {
  id: string;
  title: string;
  sourceDocId: string;
  sourceDocName: string;
  location: string;
  excerpt: string;
  fullText: string;
}

export interface KnowledgeUnit {
  topic: string;
  summary: string;
  sourceDocName: string;
  location: string;
}

export interface KnowledgeMap {
  builtAt: number;
  readingPassages: ReadingPassage[];
  knowledgeUnits: KnowledgeUnit[];
  missingMaterials: string[];
}

export type QuestionType =
  | 'single_choice'
  | 'multiple_choice'
  | 'true_false'
  | 'fill_blank'
  | 'matching'
  | 'short_answer';

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  single_choice: 'Trắc nghiệm chọn 1 đáp án',
  multiple_choice: 'Trắc nghiệm chọn nhiều đáp án',
  true_false: 'Đúng / Sai',
  fill_blank: 'Điền từ hoặc số',
  matching: 'Nối',
  short_answer: 'Trả lời ngắn',
};

export type CognitiveLevel = 'nhan_biet' | 'ket_noi' | 'van_dung';

export const COGNITIVE_LEVEL_LABELS: Record<CognitiveLevel, string> = {
  nhan_biet: 'Mức 1 – Nhận biết',
  ket_noi: 'Mức 2 – Kết nối',
  van_dung: 'Mức 3 – Vận dụng',
};

export interface MatchingPair {
  left: string;
  right: string;
}

export interface ExamQuestion {
  id: string;
  order: number;
  matrixRowId?: string;
  content: string;
  type: QuestionType;
  options?: string[];
  matchingPairs?: MatchingPair[];
  correctAnswer: string;
  correctAnswers?: string[];
  explanation: string;
  gradingGuide?: string;
  topic: string;
  level: CognitiveLevel;
  learningOutcome: string;
  points: number;
  sourceDocName: string;
  sourceLocation: string;
  readingPassageTitle?: string;
  approved: boolean;
  teacherEdited?: boolean;
  qualityFlags?: string[];
}

export interface QualityAuditCriterion {
  key: 'count' | 'points' | 'levels' | 'knowledge' | 'answers' | 'duplicates' | 'sources';
  label: string;
  status: 'pass' | 'warning' | 'fail';
  detail: string;
}

export interface QualityAuditReport {
  auditedAt: number;
  criteria: QualityAuditCriterion[];
  flaggedQuestionIds: string[];
  summary: string;
}

export interface ExamRecord {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  matrixId: string;
  matrixName: string;
  documentIds: string[];
  documentNames: string[];
  durationMinutes: number;
  readingPassages: Array<{
    title: string;
    text: string;
    sourceDocName: string;
    location: string;
  }>;
  questions: ExamQuestion[];
  totalQuestions: number;
  totalPoints: number;
  approvedCount: number;
  isFullyApproved: boolean;
  knowledgeMap?: KnowledgeMap;
  qualityReport?: QualityAuditReport;
}

export interface BankQuestionRecord extends ExamQuestion {
  savedAt: number;
  sourceExamTitle?: string;
}

export interface HistoryRecord {
  id: string;
  examId: string;
  title: string;
  createdAt: number;
  matrixName: string;
  documentNames: string[];
  totalQuestions: number;
  totalPoints: number;
  isFullyApproved: boolean;
}

export interface AppSettings {
  id: 'default';
  schoolName: string;
  teacherName: string;
  defaultGrade: string;
  fontFamily: 'Times New Roman' | 'Arial';
  fontSize: 12 | 13 | 14;
  pageMarginMm: 15 | 20 | 25;
  durationMinutes: number;
  exportFormatPreference: 'both' | 'docx' | 'pdf';
  geminiModel: 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite';
}

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'default',
  schoolName: 'TRƯỜNG TIỂU HỌC ..............................',
  teacherName: '',
  defaultGrade: 'Lớp 5',
  fontFamily: 'Times New Roman',
  fontSize: 13,
  pageMarginMm: 20,
  durationMinutes: 40,
  exportFormatPreference: 'both',
  geminiModel: 'gemini-4-hydrogen',
};

export type NavSection =
  | 'dashboard'
  | 'documents'
  | 'matrix'
  | 'generator'
  | 'bank'
  | 'history'
  | 'backup'
  | 'settings';
