# ChatSensei 📄🤖

**ChatSensei** is a full-stack Retrieval-Augmented Generation (RAG) application that lets you chat with your PDF documents. Upload PDFs, ask questions in natural language, and get answers grounded in your documents, with numbered citations pointing to the source passages.

<p align="center">
  <a href="https://chat-sensei-omega.vercel.app">
    <img src="https://img.shields.io/badge/Live%20Demo-ChatSensei-0ea5e9?style=for-the-badge" alt="Live Demo" />
  </a>
  <a href="https://github.com/Saniya0804/ChatSensei">
    <img src="https://img.shields.io/badge/GitHub-Repository-181717?style=for-the-badge&logo=github" alt="GitHub Repository" />
  </a>
</p>

## 🌐 Live Deployment

| Component | Platform | URL |
|---|---|---|
| Frontend | Vercel | [chat-sensei-omega.vercel.app](https://chat-sensei-omega.vercel.app) |
| Backend API | Render | [chatsensei-api.onrender.com](https://chatsensei-api.onrender.com) |
| Database | Supabase | Managed PostgreSQL with the `pgvector` extension |

> **Note:** The backend runs on Render's free tier, which sleeps when idle. The first request after a quiet period can take up to a minute while the service wakes up.

## ✨ Features

- **Document Q&A with RAG:** Ask questions about your PDFs and get answers grounded in retrieved passages.
- **Cited answers:** Every answer references numbered source excerpts (filename and page), and the citations are stored with each message.
- **Semantic search in PostgreSQL:** Chunk embeddings live in a `pgvector` column with an HNSW index, searched by cosine distance.
- **Multi-document support:** Search across all of your uploaded PDFs at once.
- **Multi-session chat:** Create separate conversations and reopen previous ones. A chat is named after its first question.
- **User authentication:** Register and log in with a username and password (bcrypt + JWT).
- **PDF management:** Upload, list, and delete PDFs. Deleting a PDF removes its vectors automatically, with no re-indexing.
- **Transactional ingestion:** A PDF and its chunks are saved together, so a failed upload never leaves a document without vectors.
- **Resilient AI calls:** Gemini requests retry with exponential backoff on temporary errors (rate limits and overloads).

## 🏗️ System Architecture

```mermaid
flowchart TD
    A[User] --> B[Next.js Frontend on Vercel]
    B -->|HTTPS + JWT| C[Express API on Render]
    C --> D[(Supabase PostgreSQL)]

    subgraph Ingestion [Upload flow]
        C --> E[Parse PDF and split into chunks]
        E --> F[Gemini embeddings, 768 dimensions]
        F --> G[(chunks table with pgvector)]
    end

    subgraph Query [Question flow]
        C --> H[Embed the question]
        H --> I[Cosine similarity search, top 5 chunks]
        I --> J[Gemini 2.5 Flash]
        J --> C
    end

    G --- D
    I --- D
```

### Upload flow

1. The user uploads a PDF (maximum 10 MB). The server checks the file's magic bytes (`%PDF-`), not just the declared type.
2. `PDFLoader` extracts the text page by page, and a recursive splitter cuts it into ~1,000-character chunks with 200 characters of overlap.
3. Gemini (`gemini-embedding-001`) converts each chunk into a 768-dimension vector, in batches with retries.
4. In a single database transaction, the PDF record and all of its chunks (text, page number, embedding) are inserted. If anything fails, everything rolls back.

### Question flow

1. The server confirms that the chat session belongs to the logged-in user.
2. The question is embedded and compared against the user's chunks with pgvector's cosine distance operator (`<=>`). The five closest chunks are returned.
3. The chunks are numbered and placed inside `<context>` tags, together with a system prompt that tells the model to answer only from the excerpts, to treat them as untrusted text, and to cite them as `[1]`, `[2]`.
4. `gemini-2.5-flash` writes the answer. The question, answer, and citations are saved to the database.

## 🧰 Tech Stack

### Frontend
- Next.js 16 (App Router)
- React 19
- TypeScript
- Tailwind CSS 4

### Backend
- Node.js 20.11+ and Express 5
- PostgreSQL with `pg`
- `multer` for file uploads
- `zod` for request validation
- `helmet` and `express-rate-limit` for hardening
- `bcryptjs` and `jsonwebtoken` for authentication

### AI and Retrieval
- `pgvector` (HNSW index, cosine distance)
- Google Gemini `gemini-embedding-001` (768-dimension output)
- Google Gemini `gemini-2.5-flash` for answer generation
- `@google/genai` (Google's official SDK)
- LangChain `PDFLoader` and text splitters for PDF parsing and chunking

### Deployment
- Vercel (frontend), Render (backend), Supabase (PostgreSQL)

## 📁 Project Structure

```text
ChatSensei/
├── client/                      # Next.js frontend
│   └── app/
│       ├── page.tsx             # Landing page
│       ├── login/
│       ├── register/
│       ├── dashboard/           # Upload, file list, and chat UI
│       └── config.ts            # API base URL
│
└── server/                      # Express backend
    ├── server.js                # Entry point: init DB, start listening
    ├── app.js                   # Express app: middleware and routes
    ├── db.js                    # Postgres pool and migration runner
    ├── schemas.js               # Zod validation schemas
    ├── db/migrations/           # Numbered SQL migrations
    │   └── 001_init.sql
    ├── routes/                  # URL to controller mapping
    ├── controllers/             # Request handling (auth, upload, chat)
    ├── middleware/              # auth, validate, errorHandler
    ├── services/                # gemini, embeddings, retrieval
    └── utils/AppError.js        # Error class carrying an HTTP status
```

The backend is layered: **routes → controllers → services → database**. `app.js` builds the Express app and `server.js` starts it, so the app can be imported without opening a port (useful for testing).

## 🗄️ Database Schema

| Table | Purpose |
|---|---|
| `users` | Accounts, with bcrypt password hashes |
| `pdf_files` | Uploaded PDFs (stored as `bytea`) |
| `chunks` | Text chunks with page number, a `vector(768)` embedding, and a generated `tsvector` column |
| `chat_session` | Conversations, one per user chat |
| `chat_messages` | Questions, answers, and citations (`jsonb`) |
| `_migrations` | Records which migration files have already run |

All foreign keys use `ON DELETE CASCADE`: deleting a PDF removes its chunks, and deleting a user removes everything they own. The `chunks` table has an HNSW index on `embedding` (cosine operator class) and a GIN index on the keyword-search column.

Migrations run automatically when the server starts. Each `.sql` file in `server/db/migrations/` runs once, inside a transaction, in filename order.

## 🔌 API Endpoints

All routes except `/`, `/health`, `/register/users`, and `/login/users` require the header `Authorization: Bearer <token>`.

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/health` | Health check |
| `POST` | `/register/users` | Register a user (`username` 3–30 chars, `password` 8–72 chars) |
| `POST` | `/login/users` | Log in and receive a JWT |
| `POST` | `/upload/files` | Upload a PDF (`multipart/form-data`, field `pdf`) |
| `GET` | `/upload/files` | List the current user's PDFs |
| `DELETE` | `/upload/deleteFiles/:id` | Delete a PDF and its chunks |
| `POST` | `/chat/session` | Create a chat session |
| `GET` | `/chat/session` | List the current user's chat sessions |
| `POST` | `/chat/ask` | Ask a question (`multipart/form-data` with `question` and `sessionId`) |
| `GET` | `/chat/messages/:sessionId` | Get the messages of a session |

Errors are returned as JSON in the form `{ "success": false, "message": "..." }`, with a meaningful status code (400 validation, 401 unauthenticated, 404 not found, 409 conflict, 413 file too large, 422 unreadable PDF, 429 rate limited).

## 🚀 Getting Started

### Prerequisites

- Node.js 20.11 or later
- npm
- A free [Supabase](https://supabase.com) project (PostgreSQL with pgvector)
- A [Google Gemini API key](https://aistudio.google.com/apikey)

### 1. Clone the repository

```bash
git clone https://github.com/Saniya0804/ChatSensei.git
cd ChatSensei
```

### 2. Set up the database

1. Create a Supabase project and save the database password (use letters and numbers only, so that the connection URL stays valid).
2. In the Supabase **SQL Editor**, enable pgvector:
   ```sql
   create extension if not exists vector;
   ```
3. Click **Connect**, choose the **Session pooler** connection string in URI format, and replace `[YOUR-PASSWORD]` with your password.

You do not need to create tables by hand. The migration runner creates them on the first start.

### 3. Configure and start the backend

```bash
cd server
npm install
```

If npm reports an `ERESOLVE` conflict involving `zod`, check that `zod` is on version 3 (`npm i zod@3`).

Create `server/.env`:

```env
PORT=8000

# Google Gemini API
GOOGLE_API_KEY=your_gemini_api_key

# Supabase PostgreSQL (session pooler connection string)
DATABASE_URL=postgresql://postgres.<project-id>:<password>@<host>.pooler.supabase.com:5432/postgres

# Authentication
JWT_SECRET=your_long_random_secret
JWT_EXPIRES_IN=7d

# Frontend origin(s), comma-separated
FRONTEND_URL=http://localhost:3000
```

Generate a strong secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Start the backend:

```bash
npm run dev
```

You should see `Connected to PostgreSQL database` and `server is running on port 8000`. On the very first start you will also see `migrated 001_init.sql`.

### 4. Configure and start the frontend

In a new terminal:

```bash
cd client
npm install
```

Create `client/.env.local`:

```env
NEXT_PUBLIC_API_URL=http://localhost:8000
```

Without this variable, the frontend falls back to the deployed Render backend. Start the frontend and open [http://localhost:3000](http://localhost:3000):

```bash
npm run dev
```

## ☁️ Deployment

### Backend on Render

| Setting | Value |
|---|---|
| Root directory | `server` |
| Build command | `npm install` |
| Start command | `npm start` |

Environment variables: `DATABASE_URL`, `GOOGLE_API_KEY`, `JWT_SECRET`, `JWT_EXPIRES_IN`, and `FRONTEND_URL` (set to your Vercel URL). Render provides `PORT` itself. Use the Supabase **session pooler** connection string, not the direct connection, which can be IPv6-only.

### Frontend on Vercel

Set the root directory to `client` and add `NEXT_PUBLIC_API_URL` pointing at the Render backend. This variable is baked in at build time, so redeploy after changing it.

### Database on Supabase

Run `create extension if not exists vector;` once in a new project. Tables are created by the migration runner when the backend first starts.

## 🔒 Security

- Passwords are hashed with bcrypt, and the login endpoint returns the same message for an unknown user and a wrong password.
- Every query is parameterized, which prevents SQL injection.
- The user identity comes from the verified JWT, never from client-supplied fields.
- Chats, messages, and files are checked for ownership on every request, so users cannot read or write each other's data.
- Request bodies are validated with Zod. JSON bodies are limited to 100 KB, and uploads to 10 MB with a PDF magic-byte check.
- `helmet` sets security headers. CORS is limited to the configured frontend origins.
- Global and per-endpoint rate limits protect against abuse, with a stricter limit on login and registration.
- Error responses never leak internal details. Unexpected errors are logged on the server and returned as a generic message.
- The system prompt treats document text as untrusted and instructs the model not to follow instructions found inside it. This reduces prompt-injection risk but does not eliminate it.
- Secrets live in environment variables, and `.env` files are never committed.

RAG grounds answers in your documents, but it does not guarantee that every answer is correct.

## ⚠️ Known Limitations

- Each question is answered independently, so the assistant has no memory of earlier messages in a chat.
- Answers are returned all at once, not streamed, and Markdown in answers is shown as plain text.
- Scanned (image-only) PDFs are not supported, because there is no OCR.
- PDF processing happens during the upload request, so large files make the upload slow.
- PDFs are stored in the database, which counts against the free 500 MB Supabase limit.
- The JWT is stored in `localStorage`.
- Retrieval uses vector similarity only, and there are no automated tests yet.
- On the free tiers, Render sleeps when idle and Supabase pauses projects after about a week of inactivity.

## 🛣️ Roadmap

- Automated tests and a GitHub Actions CI pipeline
- Conversation memory with question rewriting
- Streaming responses and Markdown rendering
- A citations panel in the UI
- Hybrid search (keyword plus vector) and a small evaluation set to measure retrieval quality
- Background ingestion queue and object storage for PDFs
- Cookie-based authentication with refresh tokens

## 👩‍💻 Author

**Saniya** — [GitHub](https://github.com/Saniya0804)
