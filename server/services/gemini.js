import "dotenv/config";
import { GoogleGenAI } from "@google/genai";
import { AppError } from "../utils/AppError.js";

export const ai = new GoogleGenAI({ apiKey: process.env.GOOGLE_API_KEY });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RETRYABLE = [429, 500, 503, 504];

export async function generate(params) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err) {
      const retryable = RETRYABLE.includes(err.status);
      if (!retryable) throw err;
      if (attempt >= 3)
        throw new AppError(503, "The AI service is busy right now. Please try again in a moment.");
      await sleep(1000 * 2 ** attempt);
    }
  }
}