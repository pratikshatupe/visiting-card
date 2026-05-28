# Visiting Card Scanner

Upload a photo of a business card → Tesseract.js runs OCR locally → a regex
parser pulls out the name, phone, email, company, etc. → it's stored in
MongoDB and shown in a clean list. Optionally, the app can email the card's
owner a friendly "we received your card" note. No paid AI services required.

**Stack**

- **Frontend**: Vite + React (JavaScript) + Tailwind CSS v4
- **Backend**: Node.js + Express (ES modules)
- **Database**: MongoDB (via Mongoose) — local or Atlas
- **OCR**: Tesseract.js (local, no API key)
- **Email**: Nodemailer (optional)

---

## 1. Prerequisites

You'll need two things installed / set up before starting:

1. **Node.js 18 or newer** — check with `node --version`. Download from
   [nodejs.org](https://nodejs.org/) if missing.
2. **A MongoDB connection string.** Easiest path:
   - Sign up for a **free MongoDB Atlas** account at
     [mongodb.com/cloud/atlas](https://www.mongodb.com/cloud/atlas/register).
   - Create a free shared cluster, add a database user, allow access from your
     IP, then click **Connect → Drivers** and copy the connection string. It
     looks like `mongodb+srv://USER:PASS@cluster0.xxxxx.mongodb.net/visiting_cards`.
   - (Alternative: install MongoDB locally and use
     `mongodb://127.0.0.1:27017/visiting_cards`.)

OCR runs locally via Tesseract.js — no API key, no paid services.

---

## 2. Project layout

```
visiting card/
├── backend/      ← Express API + MongoDB + Tesseract.js OCR
├── frontend/     ← Vite + React + Tailwind UI
└── README.md
```

---

## 3. Backend setup (Terminal #1)

```bash
cd backend
npm install
cp .env.example .env      # on Windows PowerShell: copy .env.example .env
```

Open `backend/.env` in your editor and fill in the values:

| Variable             | What to put                                                                |
| -------------------- | -------------------------------------------------------------------------- |
| `MONGO_URI`          | Your Atlas string, or `mongodb://127.0.0.1:27017/visiting_cards`           |
| `AUTO_SEND`          | `false` (set to `true` later after configuring SMTP)                       |
| `SMTP_*`, `MAIL_FROM`| Leave blank for now — email is fully optional (see section 6)              |

Start the backend:

```bash
npm run dev
```

You should see:

```
[mongo]  connected ✓
────────────────────────────────────────────
 Visiting Card Scanner API
 listening on  http://localhost:5000
 ...
────────────────────────────────────────────
```

Leave this terminal running.

---

## 4. Frontend setup (Terminal #2)

Open a **second terminal** (the backend has to keep running in the first one):

```bash
cd frontend
npm install
npm run dev
```

Vite will print something like:

```
VITE v8.x  ready in 400 ms
➜  Local:   http://localhost:5173/
```

Open that URL in your browser.

---

## 5. Testing it

1. Drag a photo of a business card onto the drop zone (or click to browse).
   JPG, PNG, or WEBP — up to 10 at a time.
2. Click **Upload**. The image saves immediately and is added to the list.
3. Within a few seconds, Tesseract.js OCRs the card and the regex parser
   fills in the name, designation, company, phones, emails, website, address,
   and city. The card refreshes automatically.
4. Use the **Card / Grid / Table** toggle to change how the list looks.
5. Click **Delete** to remove a card (the image file is removed too).

If OCR fails (unreadable image, no contact fields found), the card is saved
with an `extractionError` so you can see exactly what went wrong, and no
empty placeholder fields are written.

---

## 6. Email (optional)

The app works perfectly without email. To enable the "we received your
visiting card" auto-reply:

1. Fill in the SMTP block in `backend/.env`. For a Gmail account, use an
   **App Password** (Google account → Security → App passwords):

   ```
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_USER=you@gmail.com
   SMTP_PASS=your-16-char-app-password
   MAIL_FROM="You <you@gmail.com>"
   ```

2. Set `AUTO_SEND=true` if you want emails sent automatically after each
   upload. Otherwise leave it `false` and use the **Send email** button on
   each card to send manually.
3. Restart the backend (`Ctrl+C` then `npm run dev`).

If SMTP is missing or the card has no valid email address, the email step is
silently skipped and the card is marked `skipped` / `pending` — nothing crashes.

---

## 7. Useful endpoints

| Method | URL                          | What it does                              |
| ------ | ---------------------------- | ----------------------------------------- |
| POST   | `/api/cards/upload`          | Upload up to 10 images (field `cards`)    |
| GET    | `/api/cards`                 | List all cards, newest first              |
| POST   | `/api/cards/:id/send`        | Send the welcome email for one card       |
| DELETE | `/api/cards/:id`             | Delete card and its image                 |
| GET    | `/api/health`                | Check API + DB + OCR engine status        |

Uploaded images are served at
`http://localhost:5000/uploads/cards/<filename>`.

---

## 8. Daily run commands (copy/paste)

**Terminal 1 — backend**

```bash
cd backend
npm run dev
```

**Terminal 2 — frontend**

```bash
cd frontend
npm run dev
```

Then open <http://localhost:5173>.
