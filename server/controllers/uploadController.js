import multer from "multer";
import { PDFLoader } from "@langchain/community/document_loaders/fs/pdf";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { db } from "../db.js";
import { AppError } from "../utils/AppError.js";
import { embed, toVector } from "../services/embeddings.js";

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype !== "application/pdf")
      return cb(new AppError(400, "Only PDF files are allowed"));
    cb(null, true);
  },
}).single("pdf");

const splitter = new RecursiveCharacterTextSplitter({
  chunkSize: 1000,
  chunkOverlap: 200,
});

const upload = async (req, res) => {
  if (!req.file) throw new AppError(400, "No file uploaded");

  const pdfData = req.file.buffer;
  if (pdfData.subarray(0, 5).toString() !== "%PDF-")
    throw new AppError(400, "File is not a valid PDF");

  const filename = req.file.originalname;
  const userId = req.userId;

  const pages = await new PDFLoader(new Blob([pdfData], { type: "application/pdf" })).load();
  const chunks = await splitter.splitDocuments(pages);
  if (chunks.length === 0)
    throw new AppError(422, "No readable text found. Scanned PDFs are not supported yet.");

  const vectors = await embed(chunks.map((c) => c.pageContent));
  if (vectors[0].length !== 768)
    throw new Error(`Expected 768-dimension embeddings, got ${vectors[0].length}`);

  const client = await db.connect();
  try {
    await client.query("begin");

    const { rows } = await client.query(
      "insert into pdf_files(user_id, filename, pdf_data) values($1, $2, $3) returning id",
      [userId, filename, pdfData]
    );
    const pdfId = rows[0].id;

    const BATCH = 50;
    for (let start = 0; start < chunks.length; start += BATCH) {
      const slice = chunks.slice(start, start + BATCH);
      const params = [];
      const placeholders = slice.map((chunk, i) => {
        const n = params.length;
        params.push(
          pdfId,
          userId,
          chunk.metadata?.loc?.pageNumber ?? null,
          start + i,
          chunk.pageContent,
          toVector(vectors[start + i])
        );
        return `($${n + 1}, $${n + 2}, $${n + 3}, $${n + 4}, $${n + 5}, $${n + 6}::vector)`;
      });
      await client.query(
        `insert into chunks(document_id, user_id, page, chunk_index, content, embedding)
         values ${placeholders.join(", ")}`,
        params
      );
    }

    await client.query("commit");
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }

  res.status(201).json({ success: true, message: "File uploaded successfully" });
};

const fetch = async (req, res) => {
  const { rows } = await db.query(
    "select id, filename from pdf_files where user_id=$1 order by id desc",
    [req.userId]
  );
  res.json({ success: true, files: rows });
};

const deleteFile = async (req, res) => {
  const fileId = parseInt(req.params.id);
  const { rowCount } = await db.query(
    "delete from pdf_files where id=$1 and user_id=$2",
    [fileId, req.userId]
  );
  if (rowCount === 0) throw new AppError(404, "File not found");
  res.json({ success: true, message: "File deleted successfully" });
};

export { upload, uploadMiddleware, fetch, deleteFile };