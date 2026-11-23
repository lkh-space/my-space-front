import { describe, expect, it } from 'vitest';
import {
  inspectPdfLocally,
  LocalPdfCorruptedError,
} from './localPdfInspector';

describe('localPdfInspector', () => {
  it('유효한 PDF 헤더(%PDF-), 페이지 수(/Count), 비암호화 여부를 로컬에서 판독한다', async () => {
    const content = `%PDF-1.7
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 12 >>
endobj
%%EOF`;
    const file = new File([content], 'valid.pdf', { type: 'application/pdf' });

    const result = await inspectPdfLocally(file);

    expect(result).toEqual({
      isEncrypted: false,
      pageCount: 12,
    });
  });

  it('/Encrypt 딕셔너리가 포함된 PDF를 암호화 상태로 판정한다', async () => {
    const content = `%PDF-1.5
1 0 obj << /Type /Pages /Count 4 >> endobj
2 0 obj << /Filter /Standard /Encrypt 3 0 R >> endobj`;
    const file = new File([content], 'locked.pdf', { type: 'application/pdf' });

    const result = await inspectPdfLocally(file);

    expect(result.isEncrypted).toBe(true);
    expect(result.pageCount).toBe(4);
  });

  it('/Count 정보가 없으면 개별 /Type /Page 개수로 페이지 수를 추정한다', async () => {
    const content = `%PDF-1.4
1 0 obj << /Type /Page >> endobj
2 0 obj << /Type /Page >> endobj
3 0 obj << /Type /Page >> endobj`;
    const file = new File([content], 'pages.pdf', { type: 'application/pdf' });

    const result = await inspectPdfLocally(file);

    expect(result.isEncrypted).toBe(false);
    expect(result.pageCount).toBe(3);
  });

  it('%PDF- 헤더가 없거나 빈 파일이면 LocalPdfCorruptedError를 발생시킨다', async () => {
    const invalidFile = new File(['NOT A PDF FILE'], 'broken.pdf', {
      type: 'application/pdf',
    });
    const emptyFile = new File([], 'empty.pdf', { type: 'application/pdf' });

    await expect(inspectPdfLocally(invalidFile)).rejects.toBeInstanceOf(
      LocalPdfCorruptedError,
    );
    await expect(inspectPdfLocally(emptyFile)).rejects.toBeInstanceOf(
      LocalPdfCorruptedError,
    );
  });
});
