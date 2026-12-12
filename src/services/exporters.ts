import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { saveAs } from 'file-saver';
import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import {
  COGNITIVE_LEVEL_LABELS,
  QUESTION_TYPE_LABELS,
  type AppSettings,
  type BankQuestionRecord,
  type ExamQuestion,
  type ExamRecord,
  type MatrixFileRecord,
} from '../types';

export interface ExportValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export function validateExamForExport(
  exam: ExamRecord,
  linkedMatrix?: MatrixFileRecord
): ExportValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (exam.questions.length === 0) {
    errors.push('Đề chưa có câu hỏi nào.');
  }

  const unapproved = exam.questions.filter((q) => !q.approved);
  if (unapproved.length > 0) {
    errors.push(
      `Còn ${unapproved.length} câu hỏi chưa được giáo viên đánh dấu duyệt (Câu ${unapproved
        .map((q) => q.order)
        .join(', ')}). Chỉ được xuất đề chính thức sau khi duyệt toàn bộ câu hỏi.`
    );
  }

  const missingAnswer = exam.questions.filter((q) => !q.correctAnswer?.trim());
  if (missingAnswer.length > 0) {
    errors.push(
      `Có ${missingAnswer.length} câu hỏi bị thiếu đáp án (Câu ${missingAnswer
        .map((q) => q.order)
        .join(', ')}).`
    );
  }

  const actualPoints = Math.round(
    exam.questions.reduce((s, q) => s + (Number(q.points) || 0), 0) * 100
  ) / 100;

  if (linkedMatrix?.parsedMatrix) {
    if (exam.questions.length !== linkedMatrix.parsedMatrix.totalQuestions) {
      errors.push(
        `Tổng số câu hiện tại (${exam.questions.length}) không khớp ma trận đã xác nhận (${linkedMatrix.parsedMatrix.totalQuestions} câu).`
      );
    }
    const matrixPoints = Math.round(linkedMatrix.parsedMatrix.totalPoints * 100) / 100;
    if (Math.abs(actualPoints - matrixPoints) > 0.01) {
      errors.push(
        `Tổng điểm hiện tại (${actualPoints}) không khớp ma trận (${matrixPoints} điểm).`
      );
    }
  }

  const missingSources = exam.questions.filter(
    (q) => !q.sourceDocName || q.sourceDocName.includes('Cần giáo viên bổ sung')
  );
  if (missingSources.length > 0) {
    warnings.push(
      `${missingSources.length} câu hỏi chưa có tài liệu nguồn cụ thể (Câu ${missingSources
        .map((q) => q.order)
        .join(', ')}).`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

function mmToTwips(mm: number): number {
  return Math.round(mm * 56.6929);
}

function ptToHalfPt(pt: number): number {
  return pt * 2;
}

function sanitizeFileName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

function buildMatchingTableDocx(
  q: ExamQuestion,
  font: string,
  sizeHalfPt: number
): Table {
  const pairs = q.matchingPairs ?? [];
  const headerRow = new TableRow({
    children: [
      new TableCell({
        width: { size: 50, type: WidthType.PERCENTAGE },
        children: [
          new Paragraph({
            children: [new TextRun({ text: 'Cột A', bold: true, font, size: sizeHalfPt })],
          }),
        ],
      }),
      new TableCell({
        width: { size: 50, type: WidthType.PERCENTAGE },
        children: [
          new Paragraph({
            children: [new TextRun({ text: 'Cột B', bold: true, font, size: sizeHalfPt })],
          }),
        ],
      }),
    ],
  });

  const bodyRows = pairs.map(
    (pair, idx) =>
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: `${idx + 1}. ${pair.left}`, font, size: sizeHalfPt }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: `${String.fromCharCode(97 + idx)}. ${pair.right}`,
                    font,
                    size: sizeHalfPt,
                  }),
                ],
              }),
            ],
          }),
        ],
      })
  );

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [headerRow, ...bodyRows],
  });
}

export async function exportStudentDocx(
  exam: ExamRecord,
  settings: AppSettings
): Promise<void> {
  const font = settings.fontFamily;
  const size = ptToHalfPt(settings.fontSize);
  const margin = mmToTwips(settings.pageMarginMm);

  const children: Array<Paragraph | Table> = [];

  // Header info block
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 48, type: WidthType.PERCENTAGE },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `TRƯỜNG: ${settings.schoolName}`,
                      bold: true,
                      font,
                      size,
                    }),
                  ],
                }),
                new Paragraph({
                  spacing: { before: 80 },
                  children: [
                    new TextRun({
                      text: 'Họ và tên: ....................................................',
                      font,
                      size,
                    }),
                  ],
                }),
                new Paragraph({
                  spacing: { before: 60 },
                  children: [
                    new TextRun({
                      text: 'Lớp: .......................',
                      font,
                      size,
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 52, type: WidthType.PERCENTAGE },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: 'ĐỀ ÔN TẬP MÔN TIẾNG VIỆT – LỚP 5',
                      bold: true,
                      font,
                      size: size + 2,
                    }),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 80 },
                  children: [
                    new TextRun({
                      text: exam.title,
                      bold: true,
                      font,
                      size,
                    }),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 60 },
                  children: [
                    new TextRun({
                      text: `Thời gian làm bài: ${exam.durationMinutes} phút`,
                      italics: true,
                      font,
                      size,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  children.push(
    new Paragraph({
      spacing: { before: 200, after: 140 },
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 6, color: '334155' },
      },
      children: [],
    })
  );

  // Reading passages if present
  if (exam.readingPassages.length > 0) {
    exam.readingPassages.forEach((passage, idx) => {
      children.push(
        new Paragraph({
          spacing: { before: 160, after: 80 },
          keepNext: true,
          children: [
            new TextRun({
              text: `I. ĐỌC THẦM VĂN BẢN${exam.readingPassages.length > 1 ? ` ${idx + 1}` : ''}: ${passage.title}`,
              bold: true,
              font,
              size: size + 1,
            }),
          ],
        })
      );
      passage.text.split(/\n+/).forEach((para) => {
        if (para.trim()) {
          children.push(
            new Paragraph({
              spacing: { after: 80, line: 276 },
              children: [new TextRun({ text: para.trim(), font, size })],
            })
          );
        }
      });
      if (passage.sourceDocName) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            spacing: { after: 140 },
            children: [
              new TextRun({
                text: `(Theo ${passage.sourceDocName}${passage.location ? ` – ${passage.location}` : ''})`,
                italics: true,
                font,
                size: size - 2,
              }),
            ],
          })
        );
      }
    });
  }

  // Questions (NO answers, NO explanations)
  children.push(
    new Paragraph({
      spacing: { before: 140, after: 120 },
      keepNext: true,
      children: [
        new TextRun({
          text: 'CÂU HỎI VÀ BÀI TẬP',
          bold: true,
          font,
          size: size + 2,
        }),
      ],
    })
  );

  for (const q of exam.questions) {
    const hasFollowingOptions =
      (q.options && q.options.length > 0) ||
      (q.matchingPairs && q.matchingPairs.length > 0) ||
      q.type === 'short_answer';

    children.push(
      new Paragraph({
        spacing: { before: 140, after: 60, line: 276 },
        keepNext: hasFollowingOptions,
        keepLines: true,
        children: [
          new TextRun({
            text: `Câu ${q.order} (${q.points} điểm): `,
            bold: true,
            font,
            size,
          }),
          new TextRun({
            text: q.content,
            font,
            size,
          }),
        ],
      })
    );

    if (q.type === 'single_choice' || q.type === 'multiple_choice') {
      const opts = q.options ?? [];
      opts.forEach((opt, idx) => {
        children.push(
          new Paragraph({
            indent: { left: 360 },
            spacing: { after: 40, line: 260 },
            keepNext: idx < opts.length - 1,
            keepLines: true,
            children: [new TextRun({ text: opt, font, size })],
          })
        );
      });
    } else if (q.type === 'true_false') {
      children.push(
        new Paragraph({
          indent: { left: 360 },
          spacing: { after: 60 },
          keepLines: true,
          children: [
            new TextRun({
              text: '☐ Đúng          ☐ Sai',
              font,
              size,
            }),
          ],
        })
      );
    } else if (q.type === 'matching' && q.matchingPairs && q.matchingPairs.length > 0) {
      children.push(buildMatchingTableDocx(q, font, size));
      children.push(
        new Paragraph({
          spacing: { before: 60, after: 80 },
          children: [
            new TextRun({
              text: 'Trả lời nối: ....................................................................................',
              font,
              size,
            }),
          ],
        })
      );
    } else if (q.type === 'short_answer' || q.type === 'fill_blank') {
      const lineCount = q.type === 'short_answer' ? 3 : 1;
      for (let i = 0; i < lineCount; i++) {
        children.push(
          new Paragraph({
            indent: { left: 360 },
            spacing: { before: 40, after: 40 },
            keepNext: i < lineCount - 1,
            children: [
              new TextRun({
                text: '..................................................................................................................',
                font,
                size,
              }),
            ],
          })
        );
      }
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 }, // A4
            margin: { top: margin, bottom: margin, left: margin, right: margin },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, `${sanitizeFileName(exam.title)}_De_Hoc_Sinh.docx`);
}

export async function exportTeacherDocx(
  exam: ExamRecord,
  settings: AppSettings
): Promise<void> {
  const font = settings.fontFamily;
  const size = ptToHalfPt(settings.fontSize);
  const margin = mmToTwips(settings.pageMarginMm);

  const children: Array<Paragraph | Table> = [];

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        new TextRun({
          text: 'ĐÁP ÁN VÀ HƯỚNG DẪN CHẤM (DÀNH CHO GIÁO VIÊN)',
          bold: true,
          font,
          size: size + 4,
        }),
      ],
    })
  );
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 60, after: 60 },
      children: [
        new TextRun({
          text: `${exam.title} · Tổng số câu: ${exam.totalQuestions} · Tổng điểm: ${exam.totalPoints}`,
          bold: true,
          font,
          size,
        }),
      ],
    })
  );
  if (settings.teacherName) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 140 },
        children: [
          new TextRun({
            text: `Giáo viên biên soạn: ${settings.teacherName} · ${settings.schoolName}`,
            italics: true,
            font,
            size: size - 2,
          }),
        ],
      })
    );
  }

  // Quick summary table
  children.push(
    new Paragraph({
      spacing: { before: 120, after: 80 },
      keepNext: true,
      children: [new TextRun({ text: 'I. BẢNG ĐÁP ÁN TỔNG HỢP', bold: true, font, size: size + 1 })],
    })
  );

  const summaryRows = [
    new TableRow({
      children: ['Câu', 'Chủ đề', 'Mức độ', 'Đáp án đúng', 'Điểm'].map(
        (h) =>
          new TableCell({
            shading: { fill: 'EFF6FF' },
            children: [
              new Paragraph({
                children: [new TextRun({ text: h, bold: true, font, size: size - 2 })],
              }),
            ],
          })
      ),
    }),
    ...exam.questions.map(
      (q) =>
        new TableRow({
          children: [
            new TableCell({
              children: [new Paragraph({ children: [new TextRun({ text: `${q.order}`, font, size: size - 2 })] })],
            }),
            new TableCell({
              children: [new Paragraph({ children: [new TextRun({ text: q.topic, font, size: size - 2 })] })],
            }),
            new TableCell({
              children: [
                new Paragraph({
                  children: [
                    new TextRun({ text: COGNITIVE_LEVEL_LABELS[q.level] || q.level, font, size: size - 2 }),
                  ],
                }),
              ],
            }),
            new TableCell({
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text:
                        q.correctAnswers && q.correctAnswers.length > 0
                          ? q.correctAnswers.join('; ')
                          : q.correctAnswer,
                      bold: true,
                      font,
                      size: size - 2,
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              children: [
                new Paragraph({
                  children: [new TextRun({ text: `${q.points}`, font, size: size - 2 })],
                }),
              ],
            }),
          ],
        })
    ),
  ];

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: summaryRows,
    })
  );

  // Detailed answers & explanations
  children.push(
    new Paragraph({
      spacing: { before: 220, after: 100 },
      keepNext: true,
      children: [
        new TextRun({
          text: 'II. ĐÁP ÁN CHI TIẾT, GIẢI THÍCH VÀ HƯỚNG DẪN CHẤM',
          bold: true,
          font,
          size: size + 1,
        }),
      ],
    })
  );

  for (const q of exam.questions) {
    children.push(
      new Paragraph({
        spacing: { before: 140, after: 40 },
        keepNext: true,
        children: [
          new TextRun({
            text: `Câu ${q.order} (${q.points} điểm – ${QUESTION_TYPE_LABELS[q.type]} – ${COGNITIVE_LEVEL_LABELS[q.level]}): `,
            bold: true,
            font,
            size,
          }),
          new TextRun({ text: q.content, font, size }),
        ],
      })
    );
    children.push(
      new Paragraph({
        indent: { left: 280 },
        spacing: { after: 30 },
        children: [
          new TextRun({ text: 'Đáp án đúng: ', bold: true, font, size }),
          new TextRun({
            text:
              q.correctAnswers && q.correctAnswers.length > 0
                ? q.correctAnswers.join('; ')
                : q.correctAnswer,
            bold: true,
            font,
            size,
          }),
        ],
      })
    );
    children.push(
      new Paragraph({
        indent: { left: 280 },
        spacing: { after: 30 },
        children: [
          new TextRun({ text: 'Giải thích: ', bold: true, font, size }),
          new TextRun({ text: q.explanation, font, size }),
        ],
      })
    );
    if (q.gradingGuide) {
      children.push(
        new Paragraph({
          indent: { left: 280 },
          spacing: { after: 30 },
          children: [
            new TextRun({ text: 'Hướng dẫn chấm: ', bold: true, font, size }),
            new TextRun({ text: q.gradingGuide, font, size }),
          ],
        })
      );
    }
    children.push(
      new Paragraph({
        indent: { left: 280 },
        spacing: { after: 80 },
        children: [
          new TextRun({
            text: `Yêu cầu cần đạt: ${q.learningOutcome} | Nguồn: ${q.sourceDocName}${q.sourceLocation ? ` (${q.sourceLocation})` : ''}`,
            italics: true,
            font,
            size: size - 2,
          }),
        ],
      })
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: margin, bottom: margin, left: margin, right: margin },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, `${sanitizeFileName(exam.title)}_Dap_An_Giao_Vien.docx`);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function renderHtmlToA4Pdf(htmlContent: string, fileName: string, settings: AppSettings): Promise<void> {
  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-99999px';
  container.style.top = '0';
  container.style.width = '794px';
  container.style.backgroundColor = '#ffffff';
  container.style.color = '#0f172a';
  container.style.fontFamily =
    settings.fontFamily === 'Times New Roman'
      ? '"Times New Roman", Georgia, serif'
      : 'Arial, Helvetica, sans-serif';
  container.style.fontSize = `${settings.fontSize}pt`;
  container.style.lineHeight = '1.55';
  container.style.padding = `${Math.round(settings.pageMarginMm * 2.6)}px`;
  container.innerHTML = htmlContent;
  document.body.appendChild(container);

  try {
    const canvas = await html2canvas(container, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
    });

    const imgData = canvas.toDataURL('image/jpeg', 0.95);
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageWidth = 210;
    const pageHeight = 297;
    const imgWidth = pageWidth;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    let heightLeft = imgHeight;
    let position = 0;

    pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
    heightLeft -= pageHeight;

    while (heightLeft > 2) {
      position = heightLeft - imgHeight;
      pdf.addPage();
      pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;
    }

    pdf.save(fileName);
  } finally {
    document.body.removeChild(container);
  }
}

export async function exportStudentPdf(
  exam: ExamRecord,
  settings: AppSettings
): Promise<void> {
  const passagesHtml = exam.readingPassages
    .map(
      (p, idx) => `
      <div style="margin-bottom: 16px; border: 1px solid #cbd5e1; padding: 12px; background: #f8fafc;">
        <div style="font-weight: 700; margin-bottom: 6px;">I. ĐỌC THẦM VĂN BẢN${exam.readingPassages.length > 1 ? ` ${idx + 1}` : ''}: ${escapeHtml(p.title)}</div>
        ${p.text
          .split(/\n+/)
          .filter((l) => l.trim())
          .map((l) => `<p style="margin: 0 0 6px 0; text-align: justify;">${escapeHtml(l)}</p>`)
          .join('')}
        ${p.sourceDocName ? `<div style="text-align: right; font-style: italic; font-size: 0.9em; color: #475569;">(Theo ${escapeHtml(p.sourceDocName)}${p.location ? ` – ${escapeHtml(p.location)}` : ''})</div>` : ''}
      </div>`
    )
    .join('');

  const questionsHtml = exam.questions
    .map((q) => {
      let body = '';
      if (q.type === 'single_choice' || q.type === 'multiple_choice') {
        body = `<div style="margin-left: 18px; margin-top: 4px;">${(q.options ?? [])
          .map((o) => `<div style="margin-bottom: 3px;">${escapeHtml(o)}</div>`)
          .join('')}</div>`;
      } else if (q.type === 'true_false') {
        body = `<div style="margin-left: 18px; margin-top: 6px;">☐ Đúng &nbsp;&nbsp;&nbsp;&nbsp;&nbsp; ☐ Sai</div>`;
      } else if (q.type === 'matching' && q.matchingPairs?.length) {
        body = `<table style="width: 100%; border-collapse: collapse; margin-top: 6px;">
          <thead><tr><th style="border: 1px solid #94a3b8; padding: 5px; text-align: left;">Cột A</th><th style="border: 1px solid #94a3b8; padding: 5px; text-align: left;">Cột B</th></tr></thead>
          <tbody>${q.matchingPairs
            .map(
              (p, i) =>
                `<tr><td style="border: 1px solid #94a3b8; padding: 5px;">${i + 1}. ${escapeHtml(p.left)}</td><td style="border: 1px solid #94a3b8; padding: 5px;">${String.fromCharCode(97 + i)}. ${escapeHtml(p.right)}</td></tr>`
            )
            .join('')}</tbody>
        </table><div style="margin-top: 6px;">Trả lời nối: ........................................................</div>`;
      } else {
        const lines = q.type === 'short_answer' ? 3 : 1;
        body = Array.from({ length: lines })
          .map(
            () =>
              `<div style="margin-left: 18px; margin-top: 10px; border-bottom: 1px dotted #64748b; height: 14px;"></div>`
          )
          .join('');
      }
      return `<div style="margin-bottom: 14px; page-break-inside: avoid;">
        <div><strong>Câu ${q.order} (${q.points} điểm):</strong> ${escapeHtml(q.content)}</div>
        ${body}
      </div>`;
    })
    .join('');

  const html = `
    <div style="display: flex; justify-content: space-between; margin-bottom: 14px; border-bottom: 2px solid #0f172a; padding-bottom: 10px;">
      <div style="width: 48%;">
        <div style="font-weight: 700;">TRƯỜNG: ${escapeHtml(settings.schoolName)}</div>
        <div style="margin-top: 6px;">Họ và tên: .........................................</div>
        <div style="margin-top: 4px;">Lớp: ....................</div>
      </div>
      <div style="width: 48%; text-align: center;">
        <div style="font-weight: 700; font-size: 1.08em;">ĐỀ ÔN TẬP MÔN TIẾNG VIỆT – LỚP 5</div>
        <div style="font-weight: 700; margin-top: 4px;">${escapeHtml(exam.title)}</div>
        <div style="font-style: italic; margin-top: 4px;">Thời gian làm bài: ${exam.durationMinutes} phút</div>
      </div>
    </div>
    ${passagesHtml}
    <div style="font-weight: 700; margin: 12px 0 8px 0;">CÂU HỎI VÀ BÀI TẬP</div>
    ${questionsHtml}
  `;

  await renderHtmlToA4Pdf(html, `${sanitizeFileName(exam.title)}_De_Hoc_Sinh.pdf`, settings);
}

export async function exportTeacherPdf(
  exam: ExamRecord,
  settings: AppSettings
): Promise<void> {
  const summaryRows = exam.questions
    .map(
      (q) => `<tr>
        <td style="border: 1px solid #94a3b8; padding: 5px; text-align: center;">${q.order}</td>
        <td style="border: 1px solid #94a3b8; padding: 5px;">${escapeHtml(q.topic)}</td>
        <td style="border: 1px solid #94a3b8; padding: 5px;">${escapeHtml(COGNITIVE_LEVEL_LABELS[q.level])}</td>
        <td style="border: 1px solid #94a3b8; padding: 5px; font-weight: 700;">${escapeHtml(
          q.correctAnswers?.length ? q.correctAnswers.join('; ') : q.correctAnswer
        )}</td>
        <td style="border: 1px solid #94a3b8; padding: 5px; text-align: center;">${q.points}</td>
      </tr>`
    )
    .join('');

  const detailHtml = exam.questions
    .map(
      (q) => `
      <div style="margin-bottom: 12px; padding-bottom: 8px; border-bottom: 1px solid #e2e8f0; page-break-inside: avoid;">
        <div><strong>Câu ${q.order} (${q.points} điểm – ${escapeHtml(QUESTION_TYPE_LABELS[q.type])} – ${escapeHtml(COGNITIVE_LEVEL_LABELS[q.level])}):</strong> ${escapeHtml(q.content)}</div>
        <div style="margin-left: 14px; margin-top: 4px;"><strong>Đáp án đúng:</strong> ${escapeHtml(
          q.correctAnswers?.length ? q.correctAnswers.join('; ') : q.correctAnswer
        )}</div>
        <div style="margin-left: 14px; margin-top: 3px;"><strong>Giải thích:</strong> ${escapeHtml(q.explanation)}</div>
        ${q.gradingGuide ? `<div style="margin-left: 14px; margin-top: 3px;"><strong>Hướng dẫn chấm:</strong> ${escapeHtml(q.gradingGuide)}</div>` : ''}
        <div style="margin-left: 14px; margin-top: 3px; font-style: italic; font-size: 0.9em; color: #334155;">
          Yêu cầu cần đạt: ${escapeHtml(q.learningOutcome)} | Nguồn: ${escapeHtml(q.sourceDocName)}${q.sourceLocation ? ` (${escapeHtml(q.sourceLocation)})` : ''}
        </div>
      </div>`
    )
    .join('');

  const html = `
    <div style="text-align: center; margin-bottom: 14px;">
      <div style="font-weight: 700; font-size: 1.15em;">ĐÁP ÁN VÀ HƯỚNG DẪN CHẤM (DÀNH CHO GIÁO VIÊN)</div>
      <div style="font-weight: 700; margin-top: 4px;">${escapeHtml(exam.title)} · ${exam.totalQuestions} câu · ${exam.totalPoints} điểm</div>
      ${settings.teacherName ? `<div style="font-style: italic; margin-top: 4px;">Giáo viên: ${escapeHtml(settings.teacherName)} – ${escapeHtml(settings.schoolName)}</div>` : ''}
    </div>
    <div style="font-weight: 700; margin-bottom: 6px;">I. BẢNG ĐÁP ÁN TỔNG HỢP</div>
    <table style="width: 100%; border-collapse: collapse; font-size: 0.92em; margin-bottom: 16px;">
      <thead>
        <tr style="background: #eff6ff;">
          <th style="border: 1px solid #94a3b8; padding: 6px;">Câu</th>
          <th style="border: 1px solid #94a3b8; padding: 6px;">Chủ đề</th>
          <th style="border: 1px solid #94a3b8; padding: 6px;">Mức độ</th>
          <th style="border: 1px solid #94a3b8; padding: 6px;">Đáp án đúng</th>
          <th style="border: 1px solid #94a3b8; padding: 6px;">Điểm</th>
        </tr>
      </thead>
      <tbody>${summaryRows}</tbody>
    </table>
    <div style="font-weight: 700; margin-bottom: 8px;">II. CHI TIẾT ĐÁP ÁN VÀ HƯỚNG DẪN CHẤM</div>
    ${detailHtml}
  `;

  await renderHtmlToA4Pdf(html, `${sanitizeFileName(exam.title)}_Dap_An_Giao_Vien.pdf`, settings);
}

export function exportQuestionsToExcel(
  questions: Array<ExamQuestion | BankQuestionRecord>,
  fileName = 'Ngan_Hang_Cau_Hoi_Tieng_Viet_5.xlsx'
): void {
  const rows = questions.map((q, index) => ({
    STT: index + 1,
    'Chủ đề': q.topic,
    'Mức độ': COGNITIVE_LEVEL_LABELS[q.level] || q.level,
    'Dạng câu hỏi': QUESTION_TYPE_LABELS[q.type] || q.type,
    'Nội dung câu hỏi': q.content,
    'Các phương án / Cặp nối': q.options?.length
      ? q.options.join(' | ')
      : q.matchingPairs?.length
      ? q.matchingPairs.map((p, i) => `${i + 1}. ${p.left} -> ${p.right}`).join(' | ')
      : '',
    'Đáp án đúng': q.correctAnswers?.length ? q.correctAnswers.join('; ') : q.correctAnswer,
    'Giải thích': q.explanation,
    'Hướng dẫn chấm': q.gradingGuide || '',
    'Điểm số': q.points,
    'Yêu cầu cần đạt': q.learningOutcome,
    'Tài liệu nguồn': q.sourceDocName,
    'Vị trí / Trang': q.sourceLocation,
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 6 },
    { wch: 20 },
    { wch: 20 },
    { wch: 24 },
    { wch: 48 },
    { wch: 36 },
    { wch: 26 },
    { wch: 40 },
    { wch: 30 },
    { wch: 10 },
    { wch: 32 },
    { wch: 24 },
    { wch: 18 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'CauHoiTiengViet5');
  XLSX.writeFile(workbook, fileName);
}
