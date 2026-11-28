import { db } from "../db.js";
import bcrypt from "bcryptjs";
import { AppError } from "../utils/AppError.js";

export const register = async (req, res) => {
  const { username, password } = req.body;

  const existing = await db.query("select 1 from users where username=$1", [username]);
  if (existing.rowCount > 0) throw new AppError(409, "Username already exists");

  const hash = await bcrypt.hash(password, 10);
  await db.query("insert into users(username, password_hash) values($1, $2)", [username, hash]);

  res.status(201).json({ success: true, message: "User registered" });
};