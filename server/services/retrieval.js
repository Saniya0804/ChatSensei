import { db } from "../db.js";
import { embed, toVector } from "./embeddings.js";

export async function retrieve({ userId, question, k = 5 }) {
  const [queryVector] = await embed([question], "RETRIEVAL_QUERY");

  const { rows } = await db.query(
    `select c.content, c.page, d.filename,
            c.embedding <=> $2::vector as distance
     from chunks c
     join pdf_files d on d.id = c.document_id
     where c.user_id = $1
     order by c.embedding <=> $2::vector
     limit $3`,
    [userId, toVector(queryVector), k]
  );
  return rows;
}