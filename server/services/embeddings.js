import { ai } from "./gemini.js";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function embed(texts, taskType = "RETRIEVAL_DOCUMENT") {
  const out = [];
  for (let i = 0; i < texts.length; i += 50) {
    const batch = texts.slice(i, i + 50);
    for (let attempt = 0; ; attempt++) {
      try {
        const res = await ai.models.embedContent({
          model: "gemini-embedding-001",
          contents: batch,
          config: { taskType, outputDimensionality: 768 },
        });
        out.push(...res.embeddings.map((e) => e.values));
        break;
      } catch (err) {
        if (attempt >= 4) throw err;
        await sleep(1000 * 2 ** attempt);
      }
    }
  }
  return out;
}

export const toVector = (arr) => "[" + arr.join(",") + "]";