import "dotenv/config";
import fs from "fs/promises";
import path from "path";
import pg from "pg";

export const db = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 10,
});

db.on("error", (err) => console.error("Unexpected DB pool error", err));

async function migrate() {
  await db.query(
    `create table if not exists _migrations (
       name text primary key,
       ran_at timestamptz not null default now()
     )`
  );

  const dir = path.join(import.meta.dirname, "db", "migrations");
  const files = (await fs.readdir(dir)).filter((f) => f.endsWith(".sql")).sort();

  for (const file of files) {
    const done = await db.query("select 1 from _migrations where name=$1", [file]);
    if (done.rowCount > 0) continue;

    const sql = await fs.readFile(path.join(dir, file), "utf8");
    const client = await db.connect();
    try {
      await client.query("begin");
      await client.query(sql);
      await client.query("insert into _migrations(name) values($1)", [file]);
      await client.query("commit");
      console.log("migrated", file);
    } catch (err) {
      await client.query("rollback");
      throw err;
    } finally {
      client.release();
    }
  }
}

export async function initDb() {
  await migrate();
  console.log("Connected to PostgreSQL database");
}