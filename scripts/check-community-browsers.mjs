// Run through check-community-postgres.sh with the built web/API and its isolated signing key.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { issueAppToken } from "../apps/api/dist/auth/jwt.js";

const url = new URL(process.env.DATABASE_URL);
assert(["localhost", "127.0.0.1"].includes(url.hostname) && url.pathname === "/edupath_community_test");
const db = new PrismaClient();
const suffix = randomUUID().slice(0, 8);
const browser = await chromium.launch();
const accounts = [];
let campus;
try {
  campus = await db.institution.create({ data: { name: "Community test "+suffix, slug: "community-"+suffix,
    type: "COLLEGE", district: "Dhaka", verificationStatus: "VERIFIED" } });
  const pages = [];
  for (const role of ["author", "reader"]) {
    const username = role + suffix;
    const user = await db.user.create({ data: { username, email: username+"@example.invalid",
      displayName: username, emailVerifiedAt: new Date() } });
    accounts.push(user.id);
    const identity = { username, email: user.email, displayName: username, role: "STUDENT", emailVerified: true, phoneVerified: false };
    const session = { user: { id: user.id, ...identity }, token: issueAppToken({ sub: user.id, ...identity }) };
    const context = await browser.newContext();
    await context.addInitScript(s => localStorage.setItem("edupath_session", JSON.stringify(s)), session);
    const page = await context.newPage();
    await page.goto(process.env.WEB_ORIGINS+"/community");
    await page.getByLabel("Discussion room").selectOption(campus.id);
    await expect(page.getByRole("button", {name:"Start discussion"})).toBeVisible();
    pages.push(page);
  }
  const [author, reader] = pages;
  await author.getByRole("button", {name:"Start discussion"}).click();
  const body = "Which documents should I bring? "+suffix;
  await expect(reader.getByPlaceholder("Write a helpful comment...")).toBeVisible();
  await author.getByPlaceholder("Write a helpful comment...").fill(body);
  await author.getByRole("button", {name:"Send comment"}).click();
  const card = page => page.locator("article").filter({has: page.getByText(body, {exact:true})}).last();
  await expect(card(reader)).toBeVisible();
  for (const vote of ["Like", "Dislike"]) {
    await card(reader).getByRole("button", {name:vote, exact:true}).click();
    await expect(card(author).getByRole("button", {name:vote, exact:true})).toHaveText("1");
  }
  await expect(card(author).getByRole("button", {name:"Like", exact:true})).toHaveText("0");
  await author.getByRole("button", {name:"Rate 4", exact:true}).click();
  await expect(reader.locator("#community aside strong").first()).toHaveText("4.0");
  await reader.getByRole("button", {name:"Rate 2", exact:true}).click();
  await expect(author.locator("#community aside strong").first()).toHaveText("3.0");
  await reader.reload();
  await reader.getByLabel("Discussion room").selectOption(campus.id);
  await expect(card(reader).getByRole("button", {name:"Dislike", exact:true})).toHaveText("1");
  await expect(reader.locator("#community aside strong").first()).toHaveText("3.0");
  assert.equal(await db.comment.count({where:{body,authorId:accounts[0]}}), 1);
  assert.equal(await db.commentVote.count({where:{userId:accounts[1],type:"DISLIKE",comment:{body}}}), 1);
  assert.equal(await db.rating.count({where:{institutionId:campus.id}}), 2);
  console.log("PASS: new room, comment, vote switch, two ratings, reload and PostgreSQL persistence.");
} finally {
  await browser.close();
  if (campus) await db.institution.delete({where:{id:campus.id}});
  await db.user.deleteMany({where:{id:{in:accounts}}});
  await db.$disconnect();
}
