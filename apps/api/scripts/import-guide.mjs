import "dotenv/config";
import { readFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";

const file = new URL("../../web/public/media/edupath-admission-guide-en.mp4", import.meta.url);
const content = await readFile(file);
const prisma = new PrismaClient();
try {
  await prisma.guideVideo.upsert({
    where: { id: "admission" }, create: { id: "admission", content }, update: { content }
  });
  console.log(`Imported EduPath admission guide (${content.length} bytes)`);
} finally {
  await prisma.$disconnect();
}
