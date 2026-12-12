import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_MODELS = new Set(['gemini-4-hydrogen', 'gemini-3.5-flash-lite']);

function resolveModel(requested?: string): string {
  if (requested && ALLOWED_MODELS.has(requested)) {
    return requested;
  }
  return 'gemini-4-hydrogen';
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    const err = new Error(
      'Chưa cấu hình khóa kết nối Gemini trên máy chủ. Vui lòng thiết lập GEMINI_API_KEY trong phần Secrets của môi trường.'
    );
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: number }).status)
          : 0;
      const isTransient = status >= 500 || status === 0;
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 700 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

function formatGeminiError(err: unknown): { statusCode: number; message: string } {
  if (typeof err === 'object' && err !== null && 'statusCode' in err) {
    const sc = Number((err as { statusCode?: number }).statusCode) || 500;
    return {
      statusCode: sc,
      message: err instanceof Error ? err.message : 'Lỗi kết nối AI.',
    };
  }
  const rawMessage = err instanceof Error ? err.message : String(err);
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: number }).status)
      : 500;

  if (status === 403 || rawMessage.includes('PERMISSION_DENIED')) {
    return {
      statusCode: 403,
      message:
        'Kết nối Gemini bị từ chối (403). Vui lòng kiểm tra lại GEMINI_API_KEY trong Settings > Secrets.',
    };
  }
  if (status === 400 && rawMessage.includes('API_KEY_INVALID')) {
    return {
      statusCode: 400,
      message:
        'Khóa API Gemini không hợp lệ. Vui lòng kiểm tra lại cấu hình GEMINI_API_KEY trong Settings > Secrets.',
    };
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      statusCode: 429,
      message:
        'Hệ thống Gemini đang vượt quá giới hạn lượt gọi (429). Vui lòng đợi ít giây rồi thử lại.',
    };
  }
  if (status === 404 || rawMessage.includes('NOT_FOUND')) {
    return {
      statusCode: 404,
      message:
        'Mô hình Gemini được chọn không khả dụng (404). Hệ thống sẽ sử dụng mô hình gemini-4-hydrogen.',
    };
  }
  return {
    statusCode: status >= 400 && status < 600 ? status : 500,
    message: `Lỗi khi gọi Gemini: ${rawMessage}`,
  };
}

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '35mb' }));

  app.get('/api/ai/status', (_req: Request, res: Response) => {
    const configured = Boolean(process.env.GEMINI_API_KEY?.trim());
    res.json({
      configured,
      defaultModel: 'gemini-4-hydrogen',
      supportedModels: ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
    });
  });

  app.post('/api/ai/test', async (req: Request, res: Response) => {
    try {
      const ai = getAiClient();
      const model = resolveModel(req.body?.model);
      const started = Date.now();
      const response = await withRetry(() =>
        ai.models.generateContent({
          model,
          contents: 'Trả lời đúng 1 câu ngắn bằng tiếng Việt: "Kết nối Gemini hoạt động ổn định."',
        })
      );
      const latencyMs = Date.now() - started;
      res.json({
        ok: true,
        model,
        latencyMs,
        message: (response.text ?? 'Kết nối Gemini hoạt động ổn định.').trim(),
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.statusCode).json({ ok: false, error: formatted.message });
    }
  });

  app.post('/api/ai/extract-pdf', async (req: Request, res: Response) => {
    try {
      const { fileName, base64Data, mimeType, pageHint, model: reqModel } = req.body ?? {};
      if (!base64Data || typeof base64Data !== 'string') {
        res.status(400).json({ error: 'Thiếu dữ liệu tệp PDF để trích xuất.' });
        return;
      }
      const ai = getAiClient();
      const model = resolveModel(reqModel);

      const response = await withRetry(() =>
        ai.models.generateContent({
          model,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: typeof mimeType === 'string' ? mimeType : 'application/pdf',
                  data: base64Data,
                },
              },
              {
                text: `Đây là tài liệu giáo dục "${String(fileName ?? 'Tài liệu PDF')}" ${pageHint ? `(${String(pageHint)})` : ''}.
Hãy đọc và trích xuất TOÀN BỘ văn bản tiếng Việt có trong tài liệu theo đúng thứ tự từng trang, giữ nguyên dấu tiếng Việt, tiêu đề bài đọc, tác giả và nội dung câu hỏi/bài tập nếu có.
Không bịa thêm nội dung không xuất hiện trong tài liệu. Nếu trang nào mờ hoặc không đọc được chữ, ghi rõ "[Trang X: không đọc được chữ]".`,
              },
            ],
          },
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                readable: { type: Type.BOOLEAN },
                note: { type: Type.STRING },
                pages: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      pageNumber: { type: Type.INTEGER },
                      title: { type: Type.STRING },
                      text: { type: Type.STRING },
                    },
                    required: ['pageNumber', 'text'],
                  },
                },
              },
              required: ['readable', 'pages'],
            },
          },
        })
      );

      const parsed = safeParseJson(response.text, {
        readable: false,
        note: 'Không phân tích được phản hồi trích xuất PDF.',
        pages: [] as Array<{ pageNumber: number; title?: string; text: string }>,
      });
      res.json(parsed);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.statusCode).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/analyze-matrix', async (req: Request, res: Response) => {
    try {
      const { fileName, rawText, tables, model: reqModel } = req.body ?? {};
      if (!rawText && (!Array.isArray(tables) || tables.length === 0)) {
        res.status(400).json({ error: 'Không có nội dung ma trận để phân tích.' });
        return;
      }

      const ai = getAiClient();
      const model = resolveModel(reqModel);

      const tableText = Array.isArray(tables)
        ? tables
            .map((t: { rows?: string[][]; hasMergedCells?: boolean }, idx: number) => {
              const rowsStr = (t.rows ?? [])
                .map((r: string[], rIdx: number) => `Hàng ${rIdx + 1}: ${r.map((c) => `[${c}]`).join(' | ')}`)
                .join('\n');
              return `--- BẢNG ${idx + 1} ${t.hasMergedCells ? '(có ô gộp đã trải phẳng)' : ''} ---\n${rowsStr}`;
            })
            .join('\n\n')
        : '';

      const prompt = `Bạn là chuyên gia khảo thí Tiểu học môn Tiếng Việt lớp 5 theo Chương trình GDPT 2018.
Hãy đọc kỹ nội dung ma trận đề kiểm tra Word từ tệp "${String(fileName ?? 'Ma trận.docx')}" dưới đây và trích xuất thành cấu trúc JSON chính xác.

QUY TẮC NGHIÊM NGẶT:
1. GIỮ NGUYÊN cách phân loại 3 mức độ của ma trận giáo viên cung cấp:
   - Mức 1: Nhận biết (level1Count)
   - Mức 2: Kết nối (level2Count)
   - Mức 3: Vận dụng (level3Count)
   (Nếu ma trận dùng tên gọi cũ như Thông hiểu / Vận dụng thấp / Vận dụng cao nhưng vẫn xếp vào 3 cột mức độ tương ứng, giữ đúng số lượng ở 3 cột mức độ và ghi chú vào aiWarnings).
2. KHÔNG TỰ Ý SUY ĐOÁN hoặc điền bịa các ô bị thiếu hoặc trống. Nếu thiếu số câu hoặc thiếu điểm ở hàng nào, đặt giá trị là 0 và ghi rõ cảnh báo cụ thể trong "aiWarnings".
3. Đọc đầy đủ từng hàng chủ đề / mạch kiến thức (ví dụ: Đọc hiểu văn bản, Kiến thức tiếng Việt / Luyện từ và câu, Tập làm văn / Viết đoạn văn... tùy theo ma trận). Không bỏ sót hàng nào có câu hỏi hoặc điểm số.
4. Nếu có quy định dạng câu hỏi (TNKQ, Tự luận, Đúng/Sai, Nối, Điền từ, Chọn nhiều đáp án...), ghi rõ vào "questionTypes". Nếu không quy định, để chuỗi rỗng "".
5. Tính totalQuestions và totalPoints đúng theo dữ liệu đọc được; nếu tổng ở dòng Tổng cộng trong bảng khác với tổng cộng các hàng, ghi rõ mâu thuẫn vào "aiWarnings".

VĂN BẢN ĐOẠN TRONG TỆP:
${String(rawText ?? '').slice(0, 14000)}

CẤU TRÚC BẢNG TRÍCH XUẤT:
${tableText.slice(0, 18000)}`;

      const response = await withRetry(() =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction:
              'Bạn trích xuất chính xác ma trận đề kiểm tra Tiếng Việt tiểu học ra JSON. Tuyệt đối không bịa số liệu còn thiếu.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                subject: { type: Type.STRING },
                grade: { type: Type.STRING },
                title: { type: Type.STRING },
                totalQuestions: { type: Type.INTEGER },
                totalPoints: { type: Type.NUMBER },
                aiWarnings: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                rows: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      topic: { type: Type.STRING },
                      knowledgeContent: { type: Type.STRING },
                      learningOutcome: { type: Type.STRING },
                      level1Count: { type: Type.INTEGER },
                      level2Count: { type: Type.INTEGER },
                      level3Count: { type: Type.INTEGER },
                      questionTypes: { type: Type.STRING },
                      totalCount: { type: Type.INTEGER },
                      totalPoints: { type: Type.NUMBER },
                    },
                    required: [
                      'topic',
                      'knowledgeContent',
                      'learningOutcome',
                      'level1Count',
                      'level2Count',
                      'level3Count',
                      'questionTypes',
                      'totalCount',
                      'totalPoints',
                    ],
                  },
                },
              },
              required: ['subject', 'grade', 'title', 'rows', 'totalQuestions', 'totalPoints', 'aiWarnings'],
            },
          },
        })
      );

      const parsed = safeParseJson(response.text, null);
      if (!parsed) {
        res.status(502).json({ error: 'AI trả về định dạng ma trận không hợp lệ. Vui lòng thử lại.' });
        return;
      }
      res.json(parsed);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.statusCode).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/build-knowledge-map', async (req: Request, res: Response) => {
    try {
      const { matrix, documents, model: reqModel } = req.body ?? {};
      if (!matrix || !Array.isArray(documents)) {
        res.status(400).json({ error: 'Thiếu dữ liệu ma trận hoặc tài liệu kiến thức.' });
        return;
      }

      const ai = getAiClient();
      const model = resolveModel(reqModel);

      const docsSummary = documents
        .map(
          (d: {
            id: string;
            fileName: string;
            category: string;
            chunks: Array<{ index: number; pageNumber?: number; title?: string; content: string }>;
          }) => {
            const chunksStr = (d.chunks ?? [])
              .slice(0, 18)
              .map(
                (c) =>
                  `[Tệp: ${d.fileName} | ${c.pageNumber ? `Trang ${c.pageNumber}` : `Phần ${c.index + 1}`}${c.title ? ` | ${c.title}` : ''}]\n${c.content.slice(0, 1800)}`
              )
              .join('\n---\n');
            return `=== TÀI LIỆU (${d.category}): ${d.fileName} (ID: ${d.id}) ===\n${chunksStr}`;
          }
        )
        .join('\n\n')
        .slice(0, 42000);

      const prompt = `Bạn là trợ lý chuyên môn Tiếng Việt lớp 5 (GDPT 2018).
Hãy xây dựng BẢN ĐỒ KIẾN THỨC đối chiếu giữa MA TRẬN ĐỀ đã xác nhận và CÁC TÀI LIỆU GIÁO VIÊN ĐÃ TẢI LÊN.

MA TRẬN ĐÃ XÁC NHẬN:
${JSON.stringify(matrix.rows ?? [], null, 2)}

TÀI LIỆU GIÁO VIÊN ĐÃ TẢI LÊN:
${docsSummary || '(Chưa có tài liệu nào được tải lên)'}

NHIỆM VỤ:
1. Trích xuất danh sách các VĂN BẢN ĐỌC HIỂU có thật trong tài liệu giáo viên đã tải lên (ghi rõ tiêu đề chính xác, sourceDocId, sourceDocName, vị trí/trang nếu có, và nguyên văn fullText hoặc đoạn trích dài đầy đủ để ra đề đọc hiểu). TUYỆT ĐỐI KHÔNG tự sáng tác hoặc thêm văn bản đọc hiểu ngoài tài liệu được cung cấp.
2. Liệt kê các đơn vị kiến thức Tiếng Việt / Yêu cầu cần đạt tìm thấy trong tài liệu tương ứng với các chủ đề của ma trận.
3. Chỉ rõ những nội dung trong ma trận nhưng THIẾU TÀI LIỆU NGUỒN trong "missingMaterials" (ví dụ: Ma trận có phần Đọc hiểu nhưng giáo viên chưa tải lên văn bản đọc hiểu hoặc Sách giáo khoa). Không giả vờ đã đối chiếu với tài liệu chưa cung cấp.`;

      const response = await withRetry(() =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                readingPassages: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      sourceDocId: { type: Type.STRING },
                      sourceDocName: { type: Type.STRING },
                      location: { type: Type.STRING },
                      excerpt: { type: Type.STRING },
                      fullText: { type: Type.STRING },
                    },
                    required: ['title', 'sourceDocId', 'sourceDocName', 'location', 'excerpt', 'fullText'],
                  },
                },
                knowledgeUnits: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      topic: { type: Type.STRING },
                      summary: { type: Type.STRING },
                      sourceDocName: { type: Type.STRING },
                      location: { type: Type.STRING },
                    },
                    required: ['topic', 'summary', 'sourceDocName', 'location'],
                  },
                },
                missingMaterials: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['readingPassages', 'knowledgeUnits', 'missingMaterials'],
            },
          },
        })
      );

      const parsed = safeParseJson(response.text, {
        readingPassages: [],
        knowledgeUnits: [],
        missingMaterials: [],
      });
      res.json(parsed);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.statusCode).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/generate-exam-batch', async (req: Request, res: Response) => {
    try {
      const {
        matrixTitle,
        batchRows,
        startOrder,
        existingQuestionsSummary,
        readingPassages,
        documentExcerpts,
        model: reqModel,
      } = req.body ?? {};

      if (!Array.isArray(batchRows) || batchRows.length === 0) {
        res.status(400).json({ error: 'Thiếu nhóm hàng ma trận để tạo câu hỏi.' });
        return;
      }

      const ai = getAiClient();
      const model = resolveModel(reqModel);

      const expectedCount = batchRows.reduce(
        (acc: number, r: { level1Count: number; level2Count: number; level3Count: number }) =>
          acc + (r.level1Count || 0) + (r.level2Count || 0) + (r.level3Count || 0),
        0
      );

      const prompt = `Bạn là giáo viên Tiểu học giỏi chuyên môn, đang soạn ĐỀ ÔN TẬP MÔN TIẾNG VIỆT LỚP 5 ("${String(matrixTitle ?? 'Đề ôn tập Tiếng Việt lớp 5')}") theo Chương trình GDPT 2018.

NHÓM MA TRẬN CẦN TẠO ĐỢT NÀY (Bắt đầu từ Câu ${Number(startOrder ?? 1)}, TỔNG CỘNG ĐÚNG ${expectedCount} CÂU):
${JSON.stringify(batchRows, null, 2)}

CÁC VĂN BẢN ĐỌC HIỂU NGUỒN CÓ TRONG TÀI LIỆU GIÁO VIÊN:
${JSON.stringify(readingPassages ?? [], null, 2).slice(0, 22000)}

TRÍCH ĐOẠN TÀI LIỆU KIẾN THỨC GIÁO VIÊN ĐÃ TẢI LÊN:
${String(documentExcerpts ?? '').slice(0, 20000)}

CÁC CÂU HỎI ĐÃ TẠO Ở CÁC ĐỢT TRƯỚC (tránh trùng lặp nội dung):
${String(existingQuestionsSummary ?? 'Chưa có')}

QUY TẮC BẮT BUỘC:
1. TẠO ĐÚNG SỐ LƯỢNG CÂU, ĐÚNG MỨC ĐỘ VÀ ĐÚNG ĐIỂM SỐ cho từng hàng trong nhóm ma trận:
   - level1Count câu mức "nhan_biet" (Mức 1 – Nhận biết: ghi nhớ, nhận diện chi tiết/kiến thức trực tiếp)
   - level2Count câu mức "ket_noi" (Mức 2 – Kết nối: suy luận, kết nối ý, giải thích, áp dụng trong tình huống quen thuộc)
   - level3Count câu mức "van_dung" (Mức 3 – Vận dụng: giải quyết tình huống mới, nhận xét, rút ra bài học, viết/sáng tạo phù hợp học sinh lớp 5)
   - Tổng điểm các câu tạo cho mỗi hàng phải BẰNG đúng totalPoints của hàng đó.
2. QUY TẮC BẮT BUỘC VỀ ĐỌC HIỂU:
   - Chỉ tạo câu hỏi đọc hiểu dựa trên văn bản đọc hiểu có thật trong mục CÁC VĂN BẢN ĐỌC HIỂU NGUỒN ở trên.
   - TUYỆT ĐỐI KHÔNG tự sáng tác văn bản đọc hiểu mới, không tự lấy từ Internet, không hỏi chi tiết không có trong văn bản.
   - Nếu hàng ma trận yêu cầu Đọc hiểu mà danh sách văn bản đọc hiểu trống hoặc không có bài phù hợp: vẫn tạo khung câu hỏi theo đúng số câu/điểm ma trận nhưng ghi rõ ở trường sourceDocName là "Cần giáo viên bổ sung văn bản đọc hiểu" và đánh dấu cảnh báo trong qualityFlags.
   - Mỗi câu hỏi đọc hiểu phải ghi rõ "readingPassageTitle", "sourceDocName" và "sourceLocation".
3. ĐA DẠNG DẠNG CÂU HỎI (nếu ma trận quy định thì tuân thủ tuyệt đối; nếu ma trận để trống thì chọn dạng phù hợp với mục tiêu):
   - "single_choice": Trắc nghiệm chọn 1 đáp án (4 phương án A, B, C, D rõ ràng; không cố định đáp án đúng ở một chữ cái; chỉ 1 phương án đúng; các phương án bắt đầu bằng "A. ", "B. ", "C. ", "D. ").
   - "multiple_choice": Trắc nghiệm chọn nhiều đáp án (ghi rõ trong đề là chọn nhiều đáp án; options A, B, C, D; correctAnswers liệt kê đủ các đáp án đúng).
   - "true_false": Đúng / Sai (options: ["Đúng", "Sai"], nhận định rõ ràng).
   - "fill_blank": Điền từ hoặc số (có chỗ trống "......" trong câu hỏi, correctAnswer là đáp án dự kiến, gradingGuide ghi các cách diễn đạt tương đương).
   - "matching": Nối (matchingPairs gồm 3-4 cặp { left, right } rõ ràng, không trùng lặp; correctAnswer liệt kê đáp án nối đúng ví dụ "1 - b; 2 - a; 3 - c").
   - "short_answer": Trả lời ngắn (câu hỏi rõ ràng cho HS lớp 5, có correctAnswer tham khảo và gradingGuide chi tiết tiêu chí chấm & đáp án tương đương).
4. Ngôn ngữ trong sáng, chuẩn Tiếng Việt lớp 5, không bịa số trang nếu tài liệu không ghi trang (ghi "Không rõ trang" hoặc phần/tiêu đề thực tế).`;

      const response = await withRetry(() =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction:
              'Bạn là chuyên gia giáo dục tiểu học Việt Nam. Chỉ xuất JSON đúng schema. Không tự bịa văn bản đọc hiểu hoặc số trang không có trong tài liệu.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                questions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      order: { type: Type.INTEGER },
                      matrixRowId: { type: Type.STRING },
                      content: { type: Type.STRING },
                      type: { type: Type.STRING },
                      options: { type: Type.ARRAY, items: { type: Type.STRING } },
                      matchingPairs: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            left: { type: Type.STRING },
                            right: { type: Type.STRING },
                          },
                          required: ['left', 'right'],
                        },
                      },
                      correctAnswer: { type: Type.STRING },
                      correctAnswers: { type: Type.ARRAY, items: { type: Type.STRING } },
                      explanation: { type: Type.STRING },
                      gradingGuide: { type: Type.STRING },
                      topic: { type: Type.STRING },
                      level: { type: Type.STRING },
                      learningOutcome: { type: Type.STRING },
                      points: { type: Type.NUMBER },
                      sourceDocName: { type: Type.STRING },
                      sourceLocation: { type: Type.STRING },
                      readingPassageTitle: { type: Type.STRING },
                      qualityFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
                    },
                    required: [
                      'order',
                      'matrixRowId',
                      'content',
                      'type',
                      'correctAnswer',
                      'explanation',
                      'topic',
                      'level',
                      'learningOutcome',
                      'points',
                      'sourceDocName',
                      'sourceLocation',
                    ],
                  },
                },
              },
              required: ['questions'],
            },
          },
        })
      );

      const parsed = safeParseJson(response.text, { questions: [] });
      res.json(parsed);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.statusCode).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/regenerate-question', async (req: Request, res: Response) => {
    try {
      const { question, matrixRow, readingPassages, documentExcerpts, instruction, model: reqModel } =
        req.body ?? {};
      if (!question) {
        res.status(400).json({ error: 'Thiếu dữ liệu câu hỏi cần tạo lại.' });
        return;
      }

      const ai = getAiClient();
      const model = resolveModel(reqModel);

      const prompt = `Hãy tạo lại MỘT câu hỏi mới thay thế cho câu hỏi Tiếng Việt lớp 5 dưới đây, đảm bảo khác hoàn toàn về câu chữ/ngữ liệu hỏi nhưng giữ đúng chủ đề, mức độ nhận thức, điểm số và yêu cầu cần đạt.

CÂU HỎI HIỆN TẠI:
${JSON.stringify(question, null, 2)}

HÀNG MA TRẬN LIÊN QUAN:
${JSON.stringify(matrixRow ?? {}, null, 2)}

YÊU CẦU BỔ SUNG TỪ GIÁO VIÊN:
${String(instruction || 'Tạo câu hỏi mới hay hơn, sát chuẩn kiến thức Tiếng Việt lớp 5 và tài liệu nguồn.')}

VĂN BẢN ĐỌC HIỂU NGUỒN:
${JSON.stringify(readingPassages ?? [], null, 2).slice(0, 14000)}

TRÍCH ĐOẠN TÀI LIỆU:
${String(documentExcerpts ?? '').slice(0, 12000)}

Nhớ: Không bịa văn bản đọc hiểu mới. Giữ đúng level ("${String(question.level)}") và points (${Number(question.points)}).`;

      const response = await withRetry(() =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                content: { type: Type.STRING },
                type: { type: Type.STRING },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                matchingPairs: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      left: { type: Type.STRING },
                      right: { type: Type.STRING },
                    },
                    required: ['left', 'right'],
                  },
                },
                correctAnswer: { type: Type.STRING },
                correctAnswers: { type: Type.ARRAY, items: { type: Type.STRING } },
                explanation: { type: Type.STRING },
                gradingGuide: { type: Type.STRING },
                topic: { type: Type.STRING },
                level: { type: Type.STRING },
                learningOutcome: { type: Type.STRING },
                points: { type: Type.NUMBER },
                sourceDocName: { type: Type.STRING },
                sourceLocation: { type: Type.STRING },
                readingPassageTitle: { type: Type.STRING },
              },
              required: [
                'content',
                'type',
                'correctAnswer',
                'explanation',
                'topic',
                'level',
                'learningOutcome',
                'points',
                'sourceDocName',
                'sourceLocation',
              ],
            },
          },
        })
      );

      const parsed = safeParseJson(response.text, null);
      if (!parsed) {
        res.status(502).json({ error: 'Không tạo lại được câu hỏi từ AI.' });
        return;
      }
      res.json(parsed);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.statusCode).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/audit-exam', async (req: Request, res: Response) => {
    try {
      const { matrix, questions, readingPassages, model: reqModel } = req.body ?? {};
      if (!matrix || !Array.isArray(questions)) {
        res.status(400).json({ error: 'Thiếu ma trận hoặc danh sách câu hỏi để kiểm tra chất lượng.' });
        return;
      }

      const ai = getAiClient();
      const model = resolveModel(reqModel);

      const prompt = `Bạn là tổ trưởng chuyên môn khối 5, hãy kiểm tra chất lượng bộ đề ôn tập Tiếng Việt lớp 5 dưới đây đối chiếu với ma trận đã xác nhận.

MA TRẬN ĐÃ XÁC NHẬN:
${JSON.stringify(matrix, null, 2)}

VĂN BẢN ĐỌC HIỂU NGUỒN ĐƯỢC CUNG CẤP:
${JSON.stringify(
  (readingPassages ?? []).map((p: { title: string; sourceDocName: string }) => ({
    title: p.title,
    sourceDocName: p.sourceDocName,
  })),
  null,
  2
)}

DANH SÁCH CÂU HỎI ĐÃ TẠO:
${JSON.stringify(questions, null, 2).slice(0, 32000)}

Hãy đánh giá 7 tiêu chí bắt buộc sau (key chính xác là: count, points, levels, knowledge, answers, duplicates, sources):
- count (Số câu): "pass" nếu đúng tổng số câu và từng chủ đề, "fail" nếu sai.
- points (Tổng điểm): "pass" nếu đúng tổng điểm và điểm từng chủ đề, "fail" nếu sai.
- levels (Mức độ): "pass" nếu đúng phân bổ Nhận biết – Kết nối – Vận dụng và đúng năng lực yêu cầu, "warning" hoặc "fail" nếu chưa chuẩn.
- knowledge (Kiến thức): "pass" nếu đúng kiến thức Tiếng Việt lớp 5, không vượt phạm vi tài liệu, "warning" nếu cần xem lại.
- answers (Đáp án): "pass" nếu đáp án chính xác, phương án nhiễu hợp lý, giải thích rõ ràng, "warning" nếu cần chỉnh sửa.
- duplicates (Trùng lặp): "pass" nếu không trùng ý/trùng câu hỏi, "warning" nếu có câu gần giống nhau.
- sources (Nguồn): "pass" nếu có nguồn tài liệu rõ ràng và không tự bịa văn bản đọc hiểu, "warning" nếu có câu thiếu căn cứ nguồn.

Liệt kê ID của các câu cần giáo viên xem lại hoặc sửa vào "flaggedQuestionIds".`;

      const response = await withRetry(() =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
                flaggedQuestionIds: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                criteria: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      key: { type: Type.STRING },
                      label: { type: Type.STRING },
                      status: { type: Type.STRING },
                      detail: { type: Type.STRING },
                    },
                    required: ['key', 'label', 'status', 'detail'],
                  },
                },
              },
              required: ['summary', 'flaggedQuestionIds', 'criteria'],
            },
          },
        })
      );

      const parsed = safeParseJson(response.text, null);
      if (!parsed) {
        res.status(502).json({ error: 'Không nhận được báo cáo kiểm tra hợp lệ từ AI.' });
        return;
      }
      res.json(parsed);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.statusCode).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
