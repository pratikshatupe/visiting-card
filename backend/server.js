import 'dotenv/config';
import dns from 'node:dns';
// Windows can hand Node a link-local IPv6 DNS server that refuses SRV queries,
// breaking mongodb+srv:// lookups. Force IPv4 public resolvers.
dns.setServers(['8.8.8.8', '1.1.1.1', '8.8.4.4']);

import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cardRoutes from './routes/cardRoutes.js';
import { verifyTransport, getSmtpDebugInfo } from './services/mailer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI;

const app = express();
app.use(cors());
app.use(express.json());

app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

app.use('/api/cards', cardRoutes);

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    ocr: 'tesseract.js',
  });
});

app.use((err, _req, res, _next) => {
  console.error('[error middleware]', err);
  res.status(400).json({ error: err.message });
});

async function start() {
  if (!MONGO_URI) {
    console.error('[startup] MONGO_URI is missing in .env — cannot start.');
    process.exit(1);
  }

  try {
    await mongoose.connect(MONGO_URI);
    console.log('[mongo]  connected ✓');
  } catch (err) {
    console.error('[mongo]  connection failed:', err.message);
    process.exit(1);
  }

  app.listen(PORT, async () => {
    console.log('────────────────────────────────────────────');
    console.log(` Visiting Card Scanner API`);
    console.log(` listening on  http://localhost:${PORT}`);
    console.log(` uploads served at /uploads/cards/*`);
    console.log(` OCR engine: Tesseract.js (local, no paid AI)`);
    console.log('────────────────────────────────────────────');

    const smtp = getSmtpDebugInfo();
    console.log('[email] SMTP config:', JSON.stringify(smtp));
    await verifyTransport();
  });
}

start();
