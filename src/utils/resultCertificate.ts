import { isDemo } from '../demo/mode';
import type { Branding } from '../services/settingsService';

// Embed one high-resolution browser-rendered page. This keeps names in the
// student's script and avoids uploading personal details to a PDF service.
function pdfPage(canvas: HTMLCanvasElement, jpeg: Blob) {
  const parts: BlobPart[] = [];
  const offsets: number[] = [];
  let length = 0;
  function append(part: string | Blob) {
    // All PDF syntax below is ASCII. User text is only drawn on the canvas.
    parts.push(part);
    length += typeof part === 'string' ? part.length : part.size;
  }
  function object(body: string, stream?: Blob) {
    offsets.push(length);
    append(`${offsets.length} 0 obj\n<< ${body}`);
    if (stream) {
      append(` /Length ${stream.size} >>\nstream\n`);
      append(stream);
      append('\nendstream');
    } else append(' >>');
    append('\nendobj\n');
  }
  append('%PDF-1.4\n');
  object('/Type /Catalog /Pages 2 0 R');
  object('/Type /Pages /Kids [3 0 R] /Count 1');
  object('/Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /XObject << /PageImage 4 0 R >> >> /Contents 5 0 R');
  object(`/Type /XObject /Subtype /Image /Width ${canvas.width} /Height ${canvas.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, jpeg);
  object('', new Blob(['q 842 0 0 595 0 0 cm /PageImage Do Q']));
  const xref = length;
  append(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
  for (const offset of offsets) append(`${String(offset).padStart(10, '0')} 00000 n \n`);
  append(`trailer\n<< /Root 1 0 R /Size ${offsets.length + 1} >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

type Result = {
  id: string; name: string; exam: string; date: string; passed: boolean;
  score: number; total: number; percentage: number; grade: string;
};

export async function downloadCertificate(result: Result, brand: Branding) {
  const canvas = document.createElement('canvas');
  canvas.width = 842 * 3;
  canvas.height = 595 * 3;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.scale(3, 3);
  const navy = '#10294b', blue = '#185bcd', muted = '#526781';
  function rect(x: number, y: number, w: number, h: number, color: string) {
    ctx!.fillStyle = color;
    ctx!.fillRect(x, y, w, h);
  }
  function text(value: string, x: number, y: number, size: number, width: number, color = navy, weight = 600) {
    ctx!.fillStyle = color;
    ctx!.font = `${weight} ${size}px "DM Sans", sans-serif`;
    ctx!.fillText(value, x, y, width);
  }

  rect(0, 0, 842, 595, '#ffffff');
  rect(0, 0, 15, 595, blue);
  rect(15, 0, 5, 595, '#91caff');
  let titleX = 66;
  if (brand.institutionLogo?.startsWith('data:image/png;base64,')) {
    const logo = new Image();
    logo.src = brand.institutionLogo;
    await logo.decode();
    const scale = 40 / Math.max(logo.width, logo.height);
    ctx.drawImage(logo, 66, 43, logo.width * scale, logo.height * scale);
    titleX += 54;
  }
  text(brand.institutionName || 'ExamAI', titleX, 70, 21, 500);
  text('EXAM   /   RESULT', 661, 69, 12, 126, blue);
  rect(66, 99, 710, 1, '#c7d6e8');
  text(isDemo ? 'Demo result · Sample only' : 'Examination result certificate', 64, 166, 40, 710);
  text('This records the result of', 66, 214, 16, 710, muted, 400);
  text(result.name, 65, 258, 32, 710, blue);
  text(result.exam, 66, 302, 22, 710);
  text(`Submitted ${result.date}`, 66, 332, 15, 710, muted, 400);
  rect(66, 367, 710, 102, '#eff6ff');
  const details = [
    ['MARKS', `${result.score} / ${result.total}`],
    ['SCORE', `${result.percentage}%`],
    ['GRADE', result.grade],
    ['RESULT', result.passed ? 'Passed' : 'Not passed'],
  ];
  details.forEach(([label, value], i) => {
    const x = 88 + i * 176;
    text(label, x, 401, 12, 145, muted);
    text(value, x, 441, 26, 145);
  });
  text('ExamAI   /   Student copy', 66, 533, 13, 250, blue);
  ctx.textAlign = 'right';
  text(`Attempt ID   ${result.id}`, 776, 533, 12, 430, muted, 400);
  const jpeg = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.95));
  if (jpeg?.type !== 'image/jpeg') throw new Error('Could not render certificate');
  const url = URL.createObjectURL(pdfPage(canvas, jpeg));
  const link = document.createElement('a');
  link.href = url;
  link.download = `ExamAI-result-${result.id}.pdf`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
