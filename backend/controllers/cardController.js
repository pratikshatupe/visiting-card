import fs from 'node:fs/promises';
import Card from '../models/Card.js';
import { extractCard, isValidEmailFormat, isValidPhone } from '../services/extractCard.js';
import {
  sendCardReceivedMail,
  sendRawTestMail,
  verifyTransport,
  smtpStatus,
  isSmtpConfigured,
  isValidEmail,
  getSmtpDebugInfo,
} from '../services/mailer.js';

function pickPrimaryEmail(emails) {
  if (!Array.isArray(emails)) return null;
  return emails.find(isValidEmail) || null;
}

function sanitizeEmails(emails) {
  return (emails || [])
    .map((e) => String(e).trim().toLowerCase())
    .filter(isValidEmailFormat);
}

function sanitizePhones(phones) {
  return (phones || []).map((p) => String(p).trim()).filter(isValidPhone);
}

async function processOneFile(file) {
  console.log(
    '[upload] file received → filename=%s originalname=%s size=%d mimetype=%s path=%s',
    file.filename,
    file.originalname,
    file.size,
    file.mimetype,
    file.path
  );

  const card = await Card.create({
    imagePath: file.path,
    filename: file.filename,
  });
  console.log('[mongo] placeholder document created:', card._id.toString());

  try {
    const data = await extractCard(file.path);

    const emails = sanitizeEmails(data.emails);
    const phones = sanitizePhones(data.phones);

    if (data.full_name) card.fullName = data.full_name;
    if (data.designation) card.designation = data.designation;
    if (data.company) card.company = data.company;
    if (phones.length) card.phones = phones;
    if (emails.length) card.emails = emails;
    if (data.website) card.website = data.website;
    if (data.address) card.address = data.address;
    if (data.city) card.city = data.city;
    if (data.rawText) card.rawText = data.rawText;

    card.extracted = true;
    card.extractionError = '';

    console.log('[upload] parsed fields for %s:', file.filename, {
      fullName: card.fullName || '(empty)',
      designation: card.designation || '(empty)',
      company: card.company || '(empty)',
      phones: card.phones,
      emails: card.emails,
      website: card.website || '(empty)',
      city: card.city || '(empty)',
      address: card.address || '(empty)',
    });

    if (emails.length === 0) {
      console.warn(
        '[upload] no email extracted from %s — Send Email will be disabled. ' +
          'OCR text length=%d',
        file.filename,
        (data.rawText || '').length
      );
    }
  } catch (err) {
    const msg = err.message || String(err);
    card.extractionError = msg;
    card.extracted = false;
    // Persist raw OCR text even on parse failure — surfaces the misread text in the UI.
    if (err.rawText) card.rawText = err.rawText;
    console.error(
      '[upload] extraction FAILED for %s — %s\n  rawText length=%d',
      file.filename,
      msg,
      (err.rawText || '').length
    );
  }

  const autoSend = String(process.env.AUTO_SEND).toLowerCase() === 'true';
  const primaryEmail = pickPrimaryEmail(card.emails);

  if (autoSend && isSmtpConfigured() && primaryEmail) {
    try {
      await sendCardReceivedMail(card, primaryEmail);
      card.emailStatus = 'sent';
    } catch (err) {
      console.warn('[email] auto-send failed:', err.message);
      card.emailStatus = 'failed';
    }
  } else if (!primaryEmail) {
    card.emailStatus = 'skipped';
    console.log(
      '[email] status=skipped for %s — reason=%s',
      file.filename,
      card.extractionError
        ? 'extraction failed: ' + card.extractionError
        : 'no email address found in OCR text'
    );
  } else {
    card.emailStatus = 'pending';
  }

  const saved = await card.save();
  console.log(
    '[mongo] card saved → id=%s extracted=%s emails=%d phones=%d emailStatus=%s extractionError=%j',
    saved._id.toString(),
    saved.extracted,
    saved.emails.length,
    saved.phones.length,
    saved.emailStatus,
    saved.extractionError || ''
  );
  return saved;
}

export async function uploadCards(req, res) {
  try {
    const files = req.files || [];
    if (files.length === 0) {
      return res.status(400).json({ error: 'No files uploaded' });
    }
    console.log(`[upload] processing ${files.length} file(s)`);

    const results = await Promise.all(files.map(processOneFile));

    const failed = results.filter((c) => !c.extracted);
    if (failed.length > 0) {
      console.error(
        `[api] response returned with ${failed.length}/${results.length} extraction failure(s)`
      );
      return res.status(207).json({
        cards: results,
        extractionErrors: failed.map((c) => ({
          id: c._id,
          filename: c.filename,
          error: c.extractionError,
        })),
      });
    }

    console.log(`[api] response returned: ${results.length} card(s) extracted OK`);
    res.status(201).json({ cards: results });
  } catch (err) {
    console.error('[uploadCards]', err);
    res.status(500).json({ error: err.message });
  }
}

export async function listCards(_req, res) {
  try {
    const cards = await Card.find().sort({ createdAt: -1 });
    console.log(
      '[email] list — %d cards (with-email=%d / no-email=%d)',
      cards.length,
      cards.filter((c) => (c.emails || []).length > 0).length,
      cards.filter((c) => (c.emails || []).length === 0).length
    );
    res.json({ cards });
  } catch (err) {
    console.error('[listCards]', err);
    res.status(500).json({ error: err.message });
  }
}

export async function sendCardEmail(req, res) {
  console.log('[email] request received POST /api/cards/%s/send', req.params.id);
  try {
    const card = await Card.findById(req.params.id);
    if (!card) {
      console.warn('[email] card not found:', req.params.id);
      return res.status(404).json({ error: 'Card not found', stage: 'lookup' });
    }
    console.log(
      '[email] card loaded — id=%s emails=%j fullName=%j',
      card._id.toString(),
      card.emails,
      card.fullName
    );

    const status = smtpStatus();
    if (!status.ok) {
      const msg = `SMTP not configured on server — missing env: ${status.missing.join(', ')}`;
      console.error('[email] send failed:', msg);
      return res.status(400).json({ error: msg, stage: 'config', missing: status.missing });
    }

    const to = pickPrimaryEmail(card.emails);
    if (!to) {
      const msg = 'No valid email on this card';
      console.warn('[email] send failed:', msg, 'emails=', card.emails);
      card.emailStatus = 'skipped';
      await card.save();
      return res.status(400).json({ error: msg, stage: 'recipient', emails: card.emails, card });
    }

    try {
      const info = await sendCardReceivedMail(card, to);
      card.emailStatus = 'sent';
      await card.save();
      console.log('[email] persisted emailStatus=sent for', card._id.toString());
      return res.json({
        ok: true,
        card,
        info: {
          messageId: info?.messageId,
          response: info?.response,
          accepted: info?.accepted,
          rejected: info?.rejected,
        },
      });
    } catch (err) {
      console.error('[email] send failed:', err.message, err.code ? `(${err.code})` : '');
      card.emailStatus = 'failed';
      await card.save();
      return res.status(500).json({
        error: err.message,
        code: err.code,
        command: err.command,
        responseCode: err.responseCode,
        response: err.response,
        stage: 'send',
        card,
      });
    }
  } catch (err) {
    console.error('[email] unexpected error:', err);
    return res.status(500).json({ error: err.message, stage: 'unexpected' });
  }
}

export async function testEmail(req, res) {
  const to =
    (req.body && req.body.to) ||
    (req.query && req.query.to) ||
    process.env.SMTP_USER;

  console.log('[email] test endpoint hit — to=%s', to);

  const status = smtpStatus();
  if (!status.ok) {
    return res.status(400).json({
      ok: false,
      stage: 'config',
      error: `SMTP not configured — missing: ${status.missing.join(', ')}`,
      smtp: getSmtpDebugInfo(),
    });
  }

  const verify = await verifyTransport();
  if (!verify.ok) {
    return res.status(500).json({
      ok: false,
      stage: 'verify',
      error: verify.error,
      code: verify.code,
      smtp: getSmtpDebugInfo(),
    });
  }

  try {
    const info = await sendRawTestMail(to);
    return res.json({
      ok: true,
      to,
      messageId: info.messageId,
      response: info.response,
      accepted: info.accepted,
      rejected: info.rejected,
      smtp: getSmtpDebugInfo(),
    });
  } catch (err) {
    console.error('[email] test send failed:', err);
    return res.status(500).json({
      ok: false,
      stage: 'send',
      error: err.message,
      code: err.code,
      command: err.command,
      responseCode: err.responseCode,
      response: err.response,
      smtp: getSmtpDebugInfo(),
    });
  }
}

export async function deleteCard(req, res) {
  try {
    const card = await Card.findById(req.params.id);
    if (!card) return res.status(404).json({ error: 'Card not found' });

    if (card.imagePath) {
      try {
        await fs.unlink(card.imagePath);
      } catch (err) {
        if (err.code !== 'ENOENT') {
          console.warn('[deleteCard] could not remove file:', err.message);
        }
      }
    }
    await card.deleteOne();
    res.json({ ok: true, id: req.params.id });
  } catch (err) {
    console.error('[deleteCard]', err);
    res.status(500).json({ error: err.message });
  }
}
