import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  uploadCards,
  listCards,
  sendCardEmail,
  deleteCard,
  testEmail,
} from '../controllers/cardController.js';

const ALLOWED_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, 'uploads/cards'),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXT.has(ext) ? ext : '.jpg';
    const id = crypto.randomBytes(8).toString('hex');
    cb(null, `card-${Date.now()}-${id}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXT.has(ext)) {
      return cb(new Error(`Unsupported file type: ${ext}`));
    }
    cb(null, true);
  },
});

const router = Router();

router.post('/upload', upload.array('cards', 10), uploadCards);
router.get('/', listCards);
router.post('/test-email', testEmail);
router.get('/test-email', testEmail);
router.post('/:id/send', sendCardEmail);
router.delete('/:id', deleteCard);

export default router;
