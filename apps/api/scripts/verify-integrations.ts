import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { applicationDefault, cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { createClient } from "@supabase/supabase-js";

const exerciseProviders = process.argv.includes("--exercise-providers");
const failures: string[] = [];
const passed: string[] = [];
const pass = (message: string) => { passed.push(message); console.log(`PASS: ${message}`); };
const fail = (message: string) => { failures.push(message); console.error(`FAIL: ${message}`); };

if (process.env.NODE_ENV !== "production" || String(process.env.DEMO_MODE).toLowerCase() !== "false") throw new Error("Integration verification requires NODE_ENV=production and DEMO_MODE=false.");

const prisma = new PrismaClient();
try {
  try { await prisma.$queryRaw`SELECT 1`; pass("PostgreSQL accepts authenticated queries"); }
  catch (error) { fail(`PostgreSQL probe failed: ${error instanceof Error ? error.message : String(error)}`); }

  try {
    const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
    if (!projectId) throw new Error("FIREBASE_PROJECT_ID is missing");
    const app = getApps()[0] ?? initializeApp({ projectId, credential: process.env.FIREBASE_SERVICE_ACCOUNT_JSON ? cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON)) : applicationDefault() });
    await getAuth(app).listUsers(1);
    pass("Firebase Admin credentials can access the configured project");
    if (exerciseProviders) {
      const account = await prisma.user.findFirst({
        where: { firebaseUid: { not: null }, emailVerifiedAt: { not: null }, phoneVerifiedAt: { not: null } },
        orderBy: { updatedAt: "desc" }, select: { firebaseUid: true, email: true, phone: true }
      });
      if (!account?.firebaseUid) throw new Error("Sign in after linking email and phone on the same EduPath account.");
      const record = await getAuth(app).getUser(account.firebaseUid);
      if (!record.emailVerified || record.email?.toLowerCase() !== account.email.toLowerCase() ||
          !record.phoneNumber || record.phoneNumber !== account.phone) throw new Error("Firebase and PostgreSQL verification states differ.");
      pass("A linked account has matching verified email and phone in Firebase and PostgreSQL");
    }
  } catch (error) { fail(`Firebase Admin probe failed: ${error instanceof Error ? error.message : String(error)}`); }

  try {
    const url = process.env.SUPABASE_URL?.trim();
    const serverKey = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
    const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || "edupath-media";
    if (!url || !serverKey) throw new Error("Supabase URL or server secret key is missing");
    const result = await createClient(url, serverKey, { auth: { persistSession: false, autoRefreshToken: false } }).storage.getBucket(bucket);
    if (result.error) throw result.error;
    if (!result.data?.name) throw new Error("Storage bucket response was empty");
    if (exerciseProviders) {
      const storage = createClient(url, serverKey).storage.from(bucket);
      const path = `integration-probes/${crypto.randomUUID()}.png`;
      const bytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a2S8AAAAASUVORK5CYII=", "base64");
      const saved = await storage.upload(path, bytes, { contentType: "image/png", upsert: false });
      if (saved.error) throw new Error("Temporary Supabase upload failed");
      try {
        const signed = await storage.createSignedUrl(path, 60);
        if (signed.error) throw new Error("Could not sign the uploaded object");
        const response = await fetch(signed.data.signedUrl, { signal: AbortSignal.timeout(15000) });
        if (!response.ok || !Buffer.from(await response.arrayBuffer()).equals(bytes)) throw new Error("Signed download differs from the uploaded image");
      } finally {
        const deleted = await storage.remove([path]);
        if (deleted.error) throw new Error(`Remove the temporary probe at ${path}`);
      }
      pass("Supabase uploaded, signed, read back and removed a temporary image");
    }
    pass(`Supabase Storage bucket '${bucket}' is reachable`);
  } catch (error) { fail(`Supabase Storage probe failed: ${error instanceof Error ? error.message : String(error)}`); }
  if (exerciseProviders) {
    try {
      if (!process.env.GEMINI_API_KEY?.trim()) throw new Error("GEMINI_API_KEY is missing");
      const institution = await prisma.institution.findFirst({ where: { verificationStatus: "VERIFIED", sourceUrl: { not: null } } });
      if (!institution?.sourceUrl) throw new Error("A verified institution with a source URL is required.");
      const { answerEducationQuestion } = await import("../src/ai/assistant.js");
      const result = await answerEducationQuestion(institution.name, [{ id: institution.id, kind: "INSTITUTION",
        title: institution.name, detail: institution.district, url: institution.sourceUrl, verified: true }]);
      if (result.mode !== "gemini" || !result.answer.trim()) throw new Error(`Expected Gemini, received ${result.mode}`);
      pass("The app received a live Gemini generation using a published institution");
    } catch (error) { fail(`Gemini probe failed: ${error instanceof Error ? error.message : String(error)}`); }
  }
} finally { await prisma.$disconnect(); }

console.log(`\nIntegration verification: ${passed.length} passed, ${failures.length} failed.`);
if (failures.length) process.exit(1);
console.log("EduPath BD critical server integrations are reachable. No secret values were printed.");
