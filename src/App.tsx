import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type BankQuestionRecord,
  type ExamRecord,
  type KnowledgeDocumentRecord,
  type MatrixFileRecord,
  type NavSection,
} from './types';
import {
  deleteBankQuestion,
  deleteDocument,
  deleteExam,
  deleteMatrix,
  getAllBankQuestions,
  getAllDocuments,
  getAllExams,
  getAllMatrices,
  getSettings,
  saveBankQuestion,
  saveDocument,
  saveExam,
  saveManyBankQuestions,
  saveMatrix,
  saveSettings,
} from './services/db';
import {
  fetchAiStatus,
  testAiConnection,
  type AiStatusResponse,
  type AiTestResponse,
} from './services/aiClient';
import { Sidebar } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { DocumentsView } from './components/DocumentsView';
import { MatrixAnalysisView } from './components/MatrixAnalysisView';
import { ExamGeneratorView } from './components/ExamGeneratorView';
import { QuestionBankView } from './components/QuestionBankView';
import { HistoryView } from './components/HistoryView';
import { BackupView } from './components/BackupView';
import { SettingsView } from './components/SettingsView';
import { UserGuideModal } from './components/UserGuideModal';

interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
}

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [loadingDb, setLoadingDb] = useState(true);

  const [matrices, setMatrices] = useState<MatrixFileRecord[]>([]);
  const [documents, setDocuments] = useState<KnowledgeDocumentRecord[]>([]);
  const [exams, setExams] = useState<ExamRecord[]>([]);
  const [bankQuestions, setBankQuestions] = useState<BankQuestionRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);

  const [selectedMatrixId, setSelectedMatrixId] = useState<string | null>(null);
  const [activeExamId, setActiveExamId] = useState<string | null>(null);

  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [aiTestResult, setAiTestResult] = useState<AiTestResponse | null>(null);
  const [testingAi, setTestingAi] = useState(false);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
  }, []);

  const loadAllData = useCallback(async () => {
    const [mList, dList, eList, bList, sVal] = await Promise.all([
      getAllMatrices(),
      getAllDocuments(),
      getAllExams(),
      getAllBankQuestions(),
      getSettings(),
    ]);
    setMatrices(mList);
    setDocuments(dList);
    setExams(eList);
    setBankQuestions(bList);
    setSettings(sVal);
    if (mList.length > 0) {
      setSelectedMatrixId((prev) => (prev && mList.some((m) => m.id === prev) ? prev : mList[0].id));
    }
    if (eList.length > 0) {
      setActiveExamId((prev) => (prev && eList.some((e) => e.id === prev) ? prev : eList[0].id));
    }
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        await loadAllData();
        const status = await fetchAiStatus();
        setAiStatus(status);
      } catch (err) {
        notify(
          'error',
          err instanceof Error ? err.message : 'Không tải được dữ liệu từ trình duyệt.'
        );
      } finally {
        setLoadingDb(false);
      }
    })();
  }, [loadAllData, notify]);

  const handleTestAi = async () => {
    setTestingAi(true);
    try {
      const res = await testAiConnection(settings.geminiModel);
      setAiTestResult(res);
      if (res.ok) {
        notify('success', `Kết nối Gemini thành công (${res.latencyMs} ms).`);
      } else {
        notify('error', res.error || 'Không thể kết nối tới Gemini.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi mạng khi kiểm tra kết nối Gemini.';
      setAiTestResult({ ok: false, error: msg });
      notify('error', msg);
    } finally {
      setTestingAi(false);
    }
  };

  const handleSaveMatrix = async (matrix: MatrixFileRecord) => {
    await saveMatrix(matrix);
    const updated = await getAllMatrices();
    setMatrices(updated);
    setSelectedMatrixId(matrix.id);
  };

  const handleDeleteMatrix = async (id: string) => {
    await deleteMatrix(id);
    const updated = await getAllMatrices();
    setMatrices(updated);
    if (selectedMatrixId === id) {
      setSelectedMatrixId(updated[0]?.id ?? null);
    }
  };

  const handleSaveDocument = async (doc: KnowledgeDocumentRecord) => {
    await saveDocument(doc);
    setDocuments(await getAllDocuments());
  };

  const handleDeleteDocument = async (id: string) => {
    await deleteDocument(id);
    setDocuments(await getAllDocuments());
  };

  const handleSaveExam = async (exam: ExamRecord) => {
    await saveExam(exam);
    setExams(await getAllExams());
    setActiveExamId(exam.id);
  };

  const handleDeleteExam = async (examId: string) => {
    await deleteExam(examId);
    const updated = await getAllExams();
    setExams(updated);
    if (activeExamId === examId) {
      setActiveExamId(updated[0]?.id ?? null);
    }
  };

  const handleSaveToBank = async (questions: BankQuestionRecord[]) => {
    await saveManyBankQuestions(questions);
    setBankQuestions(await getAllBankQuestions());
  };

  const handleSaveSingleBankQuestion = async (q: BankQuestionRecord) => {
    await saveBankQuestion(q);
    setBankQuestions(await getAllBankQuestions());
  };

  const handleDeleteBankQuestion = async (id: string) => {
    await deleteBankQuestion(id);
    setBankQuestions(await getAllBankQuestions());
  };

  const activeExam = exams.find((e) => e.id === activeExamId) ?? null;

  const handleReuseBankQuestionIntoExam = async (q: BankQuestionRecord) => {
    if (!activeExam) {
      notify('error', 'Chưa có đề nào đang mở để đưa câu hỏi vào.');
      return;
    }
    const nextQuestions = [
      ...activeExam.questions,
      {
        ...q,
        id: `q_${Date.now()}_bank`,
        order: activeExam.questions.length + 1,
        approved: false,
      },
    ];
    const totalPoints =
      Math.round(nextQuestions.reduce((s, item) => s + (Number(item.points) || 0), 0) * 100) /
      100;
    await handleSaveExam({
      ...activeExam,
      updatedAt: Date.now(),
      questions: nextQuestions,
      totalQuestions: nextQuestions.length,
      totalPoints,
      approvedCount: nextQuestions.filter((item) => item.approved).length,
      isFullyApproved: false,
    });
    notify('success', `Đã thêm câu hỏi vào đề "${activeExam.title}".`);
    setActiveSection('generator');
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 text-slate-900">
      <Sidebar
        activeSection={activeSection}
        onSelect={setActiveSection}
        onOpenGuide={() => setGuideOpen(true)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onOpenMobile={() => setMobileMenuOpen(true)}
      />

      <main className="flex-1 min-w-0 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8 sm:py-8">
          {loadingDb ? (
            <div className="rounded-xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-600">
              Đang tải dữ liệu ứng dụng từ trình duyệt...
            </div>
          ) : (
            <>
              {activeSection === 'dashboard' && (
                <DashboardView
                  matrices={matrices}
                  documents={documents}
                  exams={exams}
                  bankQuestions={bankQuestions}
                  settings={settings}
                  aiStatus={aiStatus}
                  aiTestResult={aiTestResult}
                  testingAi={testingAi}
                  onTestAi={() => void handleTestAi()}
                  onNavigate={setActiveSection}
                  onOpenExam={(examId) => {
                    setActiveExamId(examId);
                    setActiveSection('generator');
                  }}
                />
              )}

              {activeSection === 'documents' && (
                <DocumentsView
                  matrices={matrices}
                  documents={documents}
                  settings={settings}
                  onSaveMatrix={handleSaveMatrix}
                  onDeleteMatrix={handleDeleteMatrix}
                  onSaveDocument={handleSaveDocument}
                  onDeleteDocument={handleDeleteDocument}
                  onAnalyzeMatrix={(matrixId) => {
                    setSelectedMatrixId(matrixId);
                    setActiveSection('matrix');
                  }}
                  onNotify={notify}
                />
              )}

              {activeSection === 'matrix' && (
                <MatrixAnalysisView
                  matrices={matrices}
                  selectedMatrixId={selectedMatrixId}
                  settings={settings}
                  onSelectMatrixId={setSelectedMatrixId}
                  onSaveMatrix={handleSaveMatrix}
                  onConfirmedProceed={(matrixId) => {
                    setSelectedMatrixId(matrixId);
                    setActiveSection('generator');
                  }}
                  onGoToDocuments={() => setActiveSection('documents')}
                  onNotify={notify}
                />
              )}

              {activeSection === 'generator' && (
                <ExamGeneratorView
                  matrices={matrices}
                  documents={documents}
                  activeExam={activeExam}
                  selectedMatrixId={selectedMatrixId}
                  settings={settings}
                  onSelectMatrixId={setSelectedMatrixId}
                  onSaveExam={handleSaveExam}
                  onSaveToBank={handleSaveToBank}
                  onGoToMatrix={() => setActiveSection('matrix')}
                  onGoToDocuments={() => setActiveSection('documents')}
                  onNotify={notify}
                />
              )}

              {activeSection === 'bank' && (
                <QuestionBankView
                  bankQuestions={bankQuestions}
                  hasActiveExam={Boolean(activeExam)}
                  onSaveQuestion={handleSaveSingleBankQuestion}
                  onDeleteQuestion={handleDeleteBankQuestion}
                  onReuseIntoExam={handleReuseBankQuestionIntoExam}
                  onNotify={notify}
                />
              )}

              {activeSection === 'history' && (
                <HistoryView
                  exams={exams}
                  matrices={matrices}
                  settings={settings}
                  onOpenExam={(examId) => {
                    setActiveExamId(examId);
                    setActiveSection('generator');
                  }}
                  onDeleteExam={handleDeleteExam}
                  onNotify={notify}
                />
              )}

              {activeSection === 'backup' && (
                <BackupView onReloadAllData={loadAllData} onNotify={notify} />
              )}

              {activeSection === 'settings' && (
                <SettingsView
                  settings={settings}
                  aiStatus={aiStatus}
                  aiTestResult={aiTestResult}
                  testingAi={testingAi}
                  onTestAi={() => void handleTestAi()}
                  onSaveSettings={async (next) => {
                    await saveSettings(next);
                    setSettings(next);
                  }}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </div>
      </main>

      <UserGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div
          className="fixed bottom-4 right-4 z-50 flex max-w-md flex-col gap-2"
          aria-live="polite"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`flex items-start gap-2.5 rounded-xl border bg-white px-4 py-3 text-xs font-medium shadow-lg ${
                t.type === 'success'
                  ? 'border-emerald-200 text-emerald-900'
                  : t.type === 'error'
                  ? 'border-red-200 text-red-900'
                  : 'border-blue-200 text-blue-900'
              }`}
            >
              {t.type === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : t.type === 'error' ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              ) : (
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
              )}
              <span className="flex-1 leading-relaxed">{t.message}</span>
              <button
                type="button"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
                className="text-slate-400 hover:text-slate-700"
                aria-label="Đóng thông báo"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
