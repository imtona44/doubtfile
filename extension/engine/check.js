import { startsWith } from './bytes.js';
import { checkJpeg } from './jpeg.js';
import { checkName, extension, isDocument } from './name.js';
import { checkPdf } from './pdf.js';
import { findWindowsProgram } from './programs.js';
import { ARCHIVES, identify, IMAGES, pdfHeader, PROGRAMS } from './type.js';

const EXPECTED = { jpg: 'jpeg', jpeg: 'jpeg', jpe: 'jpeg', jfif: 'jpeg', pdf: 'pdf' };

export function resultOf(findings) {
  return ['dangerous', 'suspicious', 'unchecked'].find((level) => findings.some((f) => f.level === level)) ?? 'nothing';
}

function compareType(name, type, trickyName, add) {
  const expected = EXPECTED[extension(name)];
  if (PROGRAMS.has(type)) {
    if (isDocument(name)) add('disguised-program', 'dangerous');
    else if (!trickyName) add('open-program', 'unchecked');
  } else if (type === expected) {
    return;
  } else if (!expected) {
    if (type === 'jpeg' || type === 'pdf') add('different-type', 'note');
    else add('basic-only', 'unchecked');
  } else if (type === 'jpeg' || type === 'pdf' || type === 'html' || type === 'ole' || ARCHIVES.has(type)) {
    add('wrong-type', 'suspicious');
  } else if (IMAGES.has(type)) {
    add('other-image', 'unchecked');
  } else {
    add('unrecognized', 'unchecked');
  }
}

export async function check({ name, bytes }, onFinding = () => {}) {
  const findings = [];
  const add = (id, level, offset) => {
    if (findings.some((f) => f.id === id)) return;
    const finding = offset === undefined ? { id, level } : { id, level, offset };
    findings.push(finding);
    onFinding(finding);
  };

  checkName(name, add);
  const type = identify(bytes);
  if (bytes.length === 0) {
    add('empty', 'unchecked');
  } else {
    compareType(name, type, findings.length > 0, add);
    try {
      const jpeg = startsWith(bytes, '\xff\xd8\xff');
      const header = pdfHeader(bytes);
      if (jpeg || header !== -1) {
        const program = findWindowsProgram(bytes);
        if (program > 0) add('hidden-program', 'dangerous', program);
      }
      if (jpeg) checkJpeg(bytes, add);
      if (header !== -1) await checkPdf(bytes, header, add);
    } catch {
      add('check-failed', 'unchecked');
    }
  }

  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const sha256 = [...hash].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { result: resultOf(findings), type, sha256, findings };
}
