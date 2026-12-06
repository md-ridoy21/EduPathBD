import { chromium } from "@playwright/test";
import { mkdtemp, rm, writeFile, rename } from "node:fs/promises";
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
  const visit = async path => {
    await page.goto(origin + path, {waitUntil: "domcontentloaded"});
    await page.locator("main h1, main h2").first().waitFor();
    await page.evaluate(() => document.fonts.ready);
  };
  const capture = async (heading, caption) => {
    await page.evaluate(({heading,caption}) => {
      document.getElementById("walkthrough-caption")?.remove();
      const box = document.createElement("div");
      box.id = "walkthrough-caption";
      box.style.cssText = "position:fixed;z-index:2147483647;bottom:0;left:0;right:0;padding:12px 42px;background:#082939;color:white;border-top:4px solid #41d5af;font:24px/1.5 sans-serif";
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
  await capture("EduPath BD · 01 / 07", "এসএসসি বা এইচএসসির পর কোথায় আবেদন করবে? শুরু করো নিজের প্রোফাইল দিয়ে।");
  await visit("/eligibility");
  const gpa = page.getByPlaceholder("e.g. 4.75");
  await gpa.fill("4.80");
  await page.getByPlaceholder("e.g. 4.80").fill("5.00");
  await capture("Academic profile · 02 / 07", "উদাহরণ প্রোফাইলে SSC ও HSC ফল দিলাম। নিজের গ্রুপ ও লক্ষ্যের সঙ্গে মিলিয়ে পূরণ করো।");
  await page.getByPlaceholder("e.g. 4.80").scrollIntoViewIfNeeded();
  await page.getByText("On-device pathway fit", {exact:true}).scrollIntoViewIfNeeded();
  await page.getByText(/Engineering & Technology · \d+\/100/).waitFor({timeout:20000});
  await capture("Pathway fit · 03 / 07", "ফল বদলালে ডিভাইসেই পথের মিল গণনা হয়। এই স্কোর ভর্তির নিশ্চয়তা দেয় না।");
  await visit("/institutions");
  await capture("Institution catalogue · 04 / 07", "কলেজ বা বিশ্ববিদ্যালয় খুঁজে প্রোগ্রাম দেখো। সিদ্ধান্ত নেওয়ার আগে অফিসিয়াল উৎস মিলিয়ে নাও।");
  await page.locator("#deadlines").scrollIntoViewIfNeeded();
  await capture("Admission calendar · 05 / 07", "সার্কুলার দেখে আবেদন শেষ হওয়ার তারিখ যাচাই করো। ডেমো ডেটার তারিখ উদাহরণ হিসেবে দেখানো।");
  await visit("/media");
  await page.locator("#media-map select").first().selectOption("inst_buet");
  await capture("Campus map · 06 / 07", "ক্যাম্পাস তালিকা থেকে BUET বেছে নিলাম। এখানেই ম্যাপ ও প্রকাশিত মিডিয়া পাওয়া যায়।");
  await visit("/community");
  await capture("Community · 07 / 07", "প্রতিষ্ঠানের আলোচনায় প্রশ্ন করো। উত্তরের সঙ্গে অফিসিয়াল ভর্তি নির্দেশিকা মিলিয়ে নাও।");
  const inputs = frames.map(name => `file '${name}'\nduration 9`).join("\n");
  await writeFile(join(directory,"frames.txt"), inputs + `\nfile '${frames.at(-1)}'\n`);
  execFileSync("ffmpeg", ["-hide_banner","-loglevel","error","-y","-f","concat","-safe","0","-i",join(directory,"frames.txt"),"-vf","fps=24","-c:v","libx264","-pix_fmt","yuv420p","-movflags","+faststart",output+".tmp.mp4"]);
  execFileSync("python3", ["scripts/prepare-guide-audio.py", "--video", output+".tmp.mp4"], { stdio: "inherit" });
  await rename(output+".tmp.mp4", output);
} finally {
  await browser.close();
  await rm(directory,{recursive:true,force:true});
}
