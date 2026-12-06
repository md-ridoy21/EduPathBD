import { chromium } from "@playwright/test";
import { mkdtemp, rm, writeFile, readFile, rename } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";

const origin = process.env.WALKTHROUGH_ORIGIN || "http://127.0.0.1:5173";
const directory = await mkdtemp(join(tmpdir(), "edupath-video-"));
const output = resolve("apps/web/public/media/edupath-admission-guide-en.mp4");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const frames = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  const fontPath = process.env.WALKTHROUGH_BENGALI_FONT;
  const captionFont = fontPath ? (await readFile(fontPath)).toString("base64") : null;
  const visit = async path => {
    await page.goto(origin + path, {waitUntil: "domcontentloaded"});
    await page.locator("main h1, main h2").first().waitFor();
    if (captionFont) {
      await page.addStyleTag({ content: `@font-face{font-family:GuideBangla;src:url(data:font/ttf;base64,${captionFont})}` });
      await page.evaluate(() => document.fonts.load("24px GuideBangla", "বাংলা"));
    }
    await page.evaluate(() => document.fonts.ready);
  };
  const capture = async (heading, caption) => {
    await page.evaluate(({heading,caption}) => {
      document.getElementById("walkthrough-caption")?.remove();
      const box = document.createElement("div");
      box.id = "walkthrough-caption";
      box.style.cssText = "pointer-events:none;position:fixed;z-index:2147483647;bottom:0;left:0;right:0;padding:12px 42px;background:#082939;color:white;border-top:4px solid #41d5af;font:24px/1.5 GuideBangla,sans-serif";
      const title = document.createElement("b");
      title.style.cssText = "display:block;color:#71ebcb;font-size:17px";
      title.textContent = heading;
      box.append(title, document.createTextNode(caption));
      document.body.append(box);
    }, {heading,caption});
    await page.waitForTimeout(600);
    const name = `frame-${frames.length}.png`;
    await page.screenshot({path: join(directory, name)});
    frames.push(name);
  };
  await visit("/");
  await capture("EduPath BD · 01 / 12", "এসএসসি বা এইচএসসির পর কোথায় আবেদন করবে? শুরু করো নিজের প্রোফাইল দিয়ে।");
  await visit("/eligibility");
  const gpa = page.getByPlaceholder("e.g. 4.75");
  await gpa.fill("4.80");
  await page.getByPlaceholder("e.g. 4.80").fill("5.00");
  await capture("Academic profile · 02 / 12", "উদাহরণ প্রোফাইলে SSC ও HSC ফল দিলাম। নিজের গ্রুপ ও লক্ষ্যের সঙ্গে মিলিয়ে পূরণ করো।");
  await page.getByPlaceholder("e.g. 4.80").scrollIntoViewIfNeeded();
  await page.getByText("On-device pathway fit", {exact:true}).scrollIntoViewIfNeeded();
  await page.getByText(/Engineering & Technology · \d+\/100/).waitFor({timeout:20000});
  await capture("Pathway fit · 03 / 12", "ফল বদলালে ডিভাইসেই পথের মিল গণনা হয়। এই স্কোর ভর্তির নিশ্চয়তা দেয় না।");
  await visit("/institutions");
  await capture("Institution catalogue · 04 / 12", "কলেজ বা বিশ্ববিদ্যালয় খুঁজে প্রোগ্রাম দেখো। সিদ্ধান্ত নেওয়ার আগে অফিসিয়াল উৎস মিলিয়ে নাও।");
  await page.locator("#deadlines").scrollIntoViewIfNeeded();
  await capture("Admission calendar · 05 / 12", "সার্কুলার দেখে আবেদন শেষ হওয়ার তারিখ যাচাই করো। ডেমো ডেটার তারিখ উদাহরণ হিসেবে দেখানো।");
  await visit("/media");
  await page.locator("#media-map select").first().selectOption("inst_buet");
  await capture("Campus map · 06 / 12", "ক্যাম্পাস তালিকা থেকে BUET বেছে নিলাম। এখানেই ম্যাপ ও প্রকাশিত মিডিয়া পাওয়া যায়।");
  await visit("/community");
  await capture("Community · 07 / 12", "প্রতিষ্ঠানের আলোচনায় প্রশ্ন করো। উত্তরের সঙ্গে অফিসিয়াল ভর্তি নির্দেশিকা মিলিয়ে নাও।");
  // Use the app's demo sign-in before demonstrating the personal planning tools.
  await page.getByTestId("desktop-auth-action").click();
  await page.getByRole("button", { name: /student demo/i }).click();
  await page.getByTestId("desktop-account-action").waitFor();
  await visit("/institutions");
  const compare = page.getByRole("button", { name: /^Compare / });
  await compare.nth(0).click();
  await compare.nth(1).click();
  await page.getByRole("tab", { name: /Compare/ }).click();
  const center = locator => locator.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  await center(page.locator("#institutions table"));
  await capture("Compare institutions · 08 / 12", "তুলনা টেবিলে দুই প্রতিষ্ঠানের অবস্থান, ধরন ও প্রোগ্রামের সংখ্যা পাশাপাশি দেখো।");
  await page.getByRole("tab", { name: "Discover" }).click();
  const saved = page.waitForResponse(r => r.url().includes("/api/me/shortlist/") && r.request().method() === "POST" && r.ok());
  await page.getByRole("button", { name: /^Shortlist / }).first().click();
  await saved;
  const track = page.getByRole("button", { name: "Track application" }).first();
  await center(track);
  await capture("Save and track · 09 / 12", "পছন্দের প্রতিষ্ঠান সংরক্ষণ করো। প্রোগ্রামের পাশে Track application চাপলে পরিকল্পনায় যোগ হবে।");
  await track.click();
  const doc = page.locator("#institutions input[type=checkbox]").first();
  await doc.click();
  await page.getByText(/Checklist 1\//).first().waitFor();
  await center(doc);
  await capture("Document checklist · 10 / 12", "কাগজ প্রস্তুত হলে টিক দাও। চেকলিস্টে কতটি কাজ শেষ হয়েছে দেখো।");
  const report = page.getByRole("button", { name: "Create PDF report" });
  await report.click();
  await page.getByText("PDF report downloaded.").waitFor();
  await center(report);
  await capture("Progress report · 11 / 12", "অভিভাবকের সঙ্গে শেয়ার করতে শর্টলিস্ট ও আবেদনের অগ্রগতির PDF তৈরি করো।");
  await visit("/ai");
  await page.getByRole("button", { name: "Ask Edu AI", exact: true }).click();
  const citations = page.getByText(/cited records/);
  await citations.waitFor();
  await center(citations);
  await capture("Ask Edu AI · 12 / 12", "ডেমো উত্তরের সঙ্গে উৎস দেখো। আবেদনের আগে মূল বিজ্ঞপ্তিতে শর্তগুলো মিলিয়ে নাও।");
  const inputs = frames.map(name => `file '${name}'\nduration 9`).join("\n");
  await writeFile(join(directory,"frames.txt"), inputs + `\nfile '${frames.at(-1)}'\n`);
  execFileSync("ffmpeg", ["-hide_banner","-loglevel","error","-y","-f","concat","-safe","0","-i",join(directory,"frames.txt"),"-vf","fps=24","-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",output+".tmp.mp4"]);
  execFileSync("python3", ["scripts/prepare-guide-audio.py", "--video", output+".tmp.mp4", ...(process.env.WALKTHROUGH_RECORDINGS ? ["--recordings", process.env.WALKTHROUGH_RECORDINGS] : [])], { stdio: "inherit" });
  await rename(output+".tmp.mp4", output);
} finally {
  await browser.close();
  await rm(directory,{recursive:true,force:true});
}
