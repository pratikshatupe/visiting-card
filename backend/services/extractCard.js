import { createWorker, PSM } from 'tesseract.js';
import Jimp from 'jimp';
import fs from 'node:fs/promises';
import path from 'node:path';

/* ---------- regexes ---------- */

const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const URL_RE =
  /\b((?:https?:\/\/)?(?:www\.)?[A-Z0-9-]+(?:\.[A-Z0-9-]+)+(?:\/[^\s,;]*)?)\b/gi;
// Phone: tolerates +country, parens, dots, dashes, spaces. Must contain >= 7 digits.
const PHONE_RE =
  /(?:\+?\d[\d\s\-().]{6,}\d)/g;

const PHONE_LABEL_RE = /\b(tel|phone|mobile|mob|cell|fax|ph|m|t|p|whatsapp|wa)[:.\s-]/i;
const EMAIL_LABEL_RE = /\b(e[-\s]?mail|email|mail)[:.\s-]/i;
const WEB_LABEL_RE = /\b(web|website|url|site)[:.\s-]/i;
const ADDR_HINT_RE =
  /\b(road|rd\.?|street|st\.?|avenue|ave\.?|lane|ln\.?|nagar|marg|chowk|sector|block|plot|floor|building|near|opp\.?|opposite|behind|colony|society|po\.?|p\.?\s?o\.?|po\sbox|district|state|pin|pincode|zip|cross|main|layout|phase|wing|tower|complex|park|industrial|highway)\b/i;

const DESIGNATION_KEYWORDS = [
  'ceo','cto','cfo','coo','cmo','founder','co-founder','co founder',
  'director','managing director','md','president','vice president','vp',
  'manager','head','lead','senior','junior','executive','officer',
  'engineer','developer','designer','architect','consultant','analyst',
  'specialist','administrator','admin','coordinator','supervisor',
  'partner','owner','proprietor','principal','associate','assistant',
  'sales','marketing','accounts','accountant','hr','human resources',
  'business development','operations','technical','technology',
  'advocate','lawyer','doctor','dr.','prof','professor',
];

const COMPANY_SUFFIXES = [
  'pvt','pvt.','private','ltd','ltd.','limited','llp','inc','inc.',
  'corp','corp.','corporation','co.','company','enterprises','enterprise',
  'industries','industry','solutions','services','systems','technologies',
  'tech','traders','trading','associates','consultants','consultancy','group',
];

const CITY_HINT_RE =
  /\b(mumbai|pune|delhi|new delhi|bengaluru|bangalore|chennai|kolkata|hyderabad|ahmedabad|jaipur|surat|nagpur|lucknow|kanpur|nashik|thane|navi mumbai|noida|gurugram|gurgaon|indore|bhopal|patna|chandigarh|coimbatore|kochi|trivandrum|goa)\b/i;

/* ---------- helpers ---------- */

function uniq(arr) {
  return Array.from(new Set(arr));
}

function cleanLine(s) {
  return s
    .replace(/[​-‍﻿]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizePhone(raw) {
  // Keep + and digits only, but only if the raw chunk actually looks phone-shaped.
  // Reject anything that has letters embedded (avoids capturing "ABC123" or "9to5").
  if (/[A-Za-z]/.test(raw)) return null;
  const digits = raw.replace(/[^\d+]/g, '');
  const digitsOnly = digits.replace(/\D/g, '');
  if (digitsOnly.length < 7 || digitsOnly.length > 15) return null;
  return digits;
}

export function isValidPhone(s) {
  if (typeof s !== 'string') return false;
  const digits = s.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

export function isValidEmailFormat(s) {
  if (typeof s !== 'string') return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
}

function extractEmails(text) {
  const matches = text.match(EMAIL_RE) || [];
  return uniq(matches.map((m) => m.toLowerCase())).filter(isValidEmailFormat);
}

function extractPhones(text) {
  const matches = text.match(PHONE_RE) || [];
  const cleaned = matches.map(normalizePhone).filter(Boolean);
  return uniq(cleaned);
}

function extractWebsite(text, emails) {
  const matches = text.match(URL_RE) || [];
  const emailHosts = emails.map((e) => e.split('@')[1]).filter(Boolean);
  for (const m of matches) {
    const lower = m.toLowerCase();
    const host = lower.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
    // Skip if it's just the email host
    if (emailHosts.includes(host)) continue;
    // Skip if it doesn't contain a dot followed by letters (false positives)
    if (!/\.[a-z]{2,}/.test(host)) continue;
    return lower;
  }
  return '';
}

function looksLikeName(line) {
  if (!line) return false;
  if (line.length < 3 || line.length > 60) return false;
  if (/\d/.test(line)) return false;
  if (line.includes('@')) return false;
  const words = line.split(/\s+/);
  if (words.length < 1 || words.length > 5) return false;
  // most words should start with a capital (title case) OR the whole line is title-case-ish
  const capWords = words.filter((w) => /^[A-Z][A-Za-z.'\-]*$/.test(w));
  return capWords.length >= Math.max(1, words.length - 1);
}

function looksLikeDesignation(line) {
  if (!line) return false;
  const low = line.toLowerCase();
  return DESIGNATION_KEYWORDS.some((k) => low.includes(k));
}

function looksLikeCompany(line) {
  if (!line) return false;
  const low = line.toLowerCase();
  if (COMPANY_SUFFIXES.some((s) => low.includes(s))) return true;
  const words = line.split(/\s+/);
  if (words.length >= 2 && line === line.toUpperCase() && /[A-Z]/.test(line)) {
    return true;
  }
  return false;
}

function looksLikeAddress(line) {
  return ADDR_HINT_RE.test(line) || /\b\d{6}\b/.test(line);
}

function extractCity(addressOrText) {
  const m = (addressOrText || '').match(CITY_HINT_RE);
  return m ? m[0].replace(/\b\w/g, (c) => c.toUpperCase()) : '';
}

function parseStructured(rawText) {
  const lines = rawText
    .split(/\r?\n/)
    .map(cleanLine)
    .filter(Boolean);

  const emails = extractEmails(rawText);
  const phones = extractPhones(rawText);
  const website = extractWebsite(rawText, emails);

  console.log('[parser] emails:', emails);
  console.log('[parser] phones:', phones);
  console.log('[parser] website:', website || '(none)');

  let fullName = '';
  let designation = '';
  let company = '';
  const addressLines = [];

  const tagged = lines.map((line) => {
    EMAIL_RE.lastIndex = 0;
    const hasEmail = EMAIL_RE.test(line);
    EMAIL_RE.lastIndex = 0;
    const hasPhone =
      PHONE_LABEL_RE.test(line) ||
      (line.replace(/\D/g, '').length >= 7 && /\d/.test(line) && !hasEmail);
    const hasWeb = WEB_LABEL_RE.test(line) || /\bwww\.|https?:\/\//i.test(line);
    return { line, hasEmail, hasPhone, hasWeb };
  });

  const textLines = tagged.filter(
    (t) => !t.hasEmail && !t.hasPhone && !t.hasWeb && !looksLikeAddress(t.line)
  );

  for (const t of textLines) {
    if (!designation && looksLikeDesignation(t.line)) {
      designation = t.line;
      break;
    }
  }

  for (const t of textLines) {
    if (t.line === designation) continue;
    if (!company && looksLikeCompany(t.line)) {
      company = t.line;
      break;
    }
  }

  for (const t of textLines) {
    if (t.line === designation || t.line === company) continue;
    if (looksLikeName(t.line)) {
      fullName = t.line;
      break;
    }
  }

  // Fallback name: if nothing matched looksLikeName, take the first non-contact line
  // shorter than 60 chars (better than empty).
  if (!fullName && textLines.length > 0) {
    const fallback = textLines.find(
      (t) =>
        t.line !== designation &&
        t.line !== company &&
        t.line.length <= 60 &&
        !looksLikeAddress(t.line)
    );
    if (fallback) fullName = fallback.line;
  }

  for (const t of tagged) {
    if (looksLikeAddress(t.line) && !t.hasEmail && !t.hasWeb) {
      addressLines.push(t.line);
    }
  }
  const address = addressLines.join(', ');
  const city = extractCity(address || rawText);

  return {
    full_name: fullName,
    designation,
    company,
    phones,
    emails,
    website,
    address,
    city,
  };
}

/* ---------- image preprocessing ---------- */

async function preprocessImage(imagePath) {
  // Returns a Buffer of a preprocessed PNG suitable for Tesseract.
  // Tesseract works best on grayscale ~300 DPI text. We upscale small images,
  // normalize, increase contrast, and convert to greyscale. We also use the
  // jimp auto-orient via reading EXIF (jimp does this automatically when
  // loading JPEGs that contain orientation tags).
  const img = await Jimp.read(imagePath);

  // Upscale if smaller than 1200px wide — Tesseract needs detail.
  const targetW = 1600;
  if (img.bitmap.width < targetW) {
    const factor = targetW / img.bitmap.width;
    img.scale(factor);
  } else if (img.bitmap.width > 3200) {
    img.scaleToFit(3200, Jimp.AUTO);
  }

  img
    .greyscale()
    .normalize()
    .contrast(0.25);

  return img.getBufferAsync(Jimp.MIME_PNG);
}

async function runOcr(imageInput, label, psm = PSM.AUTO) {
  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && m.progress === 1) {
        console.log(`[ocr:${label}] recognition complete`);
      }
    },
  });
  try {
    if (psm !== PSM.AUTO) {
      await worker.setParameters({ tessedit_pageseg_mode: psm });
    }
    const { data } = await worker.recognize(imageInput);
    return (data && data.text) || '';
  } finally {
    await worker.terminate();
  }
}

function scoreParsed(parsed) {
  // Higher score = more fields extracted.
  let s = 0;
  if (parsed.full_name) s += 2;
  if (parsed.company) s += 2;
  if (parsed.designation) s += 1;
  if (parsed.website) s += 1;
  if (parsed.address) s += 1;
  if (parsed.city) s += 1;
  s += (parsed.emails?.length || 0) * 3;
  s += (parsed.phones?.length || 0) * 2;
  return s;
}

/* ---------- main entry ---------- */

export async function extractCard(imagePath) {
  console.log('[ocr] starting on file:', imagePath);

  // Confirm the file is actually readable.
  try {
    const stat = await fs.stat(imagePath);
    console.log('[ocr] file ok — size=%d bytes ext=%s', stat.size, path.extname(imagePath));
  } catch (err) {
    throw new Error(`Image file not readable: ${imagePath} — ${err.message}`);
  }

  // --- Pass 1: original image, auto layout
  let rawText = '';
  try {
    rawText = await runOcr(imagePath, 'pass1-raw');
  } catch (err) {
    console.warn('[ocr] pass1 failed:', err.message);
  }
  console.log('[ocr] pass1 raw text (%d chars):\n---\n%s\n---', rawText.length, rawText.trim());

  let bestText = rawText;
  let bestParsed = parseStructured(rawText || '');
  let bestScore = scoreParsed(bestParsed);
  console.log('[parser] pass1 score=%d', bestScore);

  // --- Pass 2: preprocessed image, auto layout
  let preprocessed = null;
  try {
    preprocessed = await preprocessImage(imagePath);
    const t2 = await runOcr(preprocessed, 'pass2-clean');
    console.log('[ocr] pass2 raw text (%d chars):\n---\n%s\n---', t2.length, t2.trim());
    const p2 = parseStructured(t2 || '');
    const s2 = scoreParsed(p2);
    console.log('[parser] pass2 score=%d', s2);
    if (s2 > bestScore) {
      bestText = t2;
      bestParsed = p2;
      bestScore = s2;
    }
  } catch (err) {
    console.warn('[ocr] pass2 (preprocessed) failed:', err.message);
  }

  // --- Pass 3: preprocessed image, PSM 6 (uniform block) — useful for tightly
  // laid out cards where auto layout segments the columns wrong.
  if (bestScore < 6 && preprocessed) {
    try {
      const t3 = await runOcr(preprocessed, 'pass3-psm6', PSM.SINGLE_BLOCK);
      console.log('[ocr] pass3 raw text (%d chars):\n---\n%s\n---', t3.length, t3.trim());
      const p3 = parseStructured(t3 || '');
      const s3 = scoreParsed(p3);
      console.log('[parser] pass3 score=%d', s3);
      if (s3 > bestScore) {
        bestText = t3;
        bestParsed = p3;
        bestScore = s3;
      }
    } catch (err) {
      console.warn('[ocr] pass3 (psm6) failed:', err.message);
    }
  }

  if (!bestText || !bestText.trim()) {
    throw new Error(
      'OCR produced no text. The image may be blank, severely blurred, ' +
        'or have unsupported orientation. Try a sharper, well-lit photo.'
    );
  }

  console.log('[parser] final parsed fields:', {
    name: bestParsed.full_name || '(none)',
    company: bestParsed.company || '(none)',
    designation: bestParsed.designation || '(none)',
    phones: bestParsed.phones,
    emails: bestParsed.emails,
    website: bestParsed.website || '(none)',
    city: bestParsed.city || '(none)',
    address: bestParsed.address || '(none)',
  });

  // A real visiting-card extraction needs at least one machine-actionable
  // contact field (email / phone / website) OR a recognizable company name.
  // A lone "looks-like-name" line by itself is almost always a parser fallback
  // mis-firing on gibberish OCR output — surface that as an extraction error
  // rather than silently saving "Yo Bg" as the user's name.
  const hasContact =
    bestParsed.emails.length > 0 ||
    bestParsed.phones.length > 0 ||
    Boolean(bestParsed.website) ||
    Boolean(bestParsed.company) ||
    Boolean(bestParsed.address);

  if (!hasContact) {
    const err = new Error(
      'OCR ran but no usable contact fields (email / phone / website / company / address) ' +
        'could be parsed. The image may not be a printed business card, or it is too ' +
        'blurred / low-contrast / rotated. Try a sharper, well-lit photo with the card flat ' +
        'and right-side-up.'
    );
    err.rawText = bestText;
    throw err;
  }

  return { ...bestParsed, rawText: bestText };
}
