import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { sql } from "./db";

async function encryptionKey(): Promise<Buffer> {
  const fromEnv = process.env.TOKEN_ENCRYPTION_KEY?.trim();
  if (fromEnv) return scryptSync(fromEnv, "gmailiq-token", 32);

  const existing = await sql<{ value: string }>("select value from app_secrets where name = $1", [
    "token_encryption_key",
  ]);
  if (existing[0]?.value) return Buffer.from(existing[0].value, "hex");

  const generated = randomBytes(32).toString("hex");
  await sql(
    "insert into app_secrets (name, value) values ($1, $2) on conflict (name) do nothing",
    ["token_encryption_key", generated],
  );
  const stored = await sql<{ value: string }>("select value from app_secrets where name = $1", [
    "token_encryption_key",
  ]);
  return Buffer.from(stored[0]?.value ?? generated, "hex");
}

export async function encryptSecret(plain: string): Promise<string> {
  const key = await encryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export async function decryptSecret(payload: string): Promise<string> {
  const [ivHex, tagHex, dataHex] = payload.split(":");
  if (!ivHex || !tagHex || !dataHex) throw new Error("Invalid encrypted payload");
  const key = await encryptionKey();
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([decipher.update(Buffer.from(dataHex, "hex")), decipher.final()]).toString("utf8");
}
