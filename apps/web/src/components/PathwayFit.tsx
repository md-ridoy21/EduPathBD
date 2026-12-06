import { useState, useEffect } from "react";
import { pathways } from "../data/demo";
import { predictPathwayFit } from "../lib/local-pathway-model";
import { useLocale } from "../lib/locale";

export function PathwayFit({ level, group, gpa, target }: { level: string; group: string; gpa: string; target: string }) {
  const { text } = useLocale();
  const [score, setScore] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const id = level === "SSC" ? "technical" : target === "General" ? "general" : target.toLowerCase();
  const pathway = pathways.find(item => item.id === id);
  const valid = (level === "SSC" || level === "HSC") && Number(gpa) >= 1 && Number(gpa) <= 5;
  useEffect(() => {
    let active = true;
    setScore(null); setFailed(false);
    if (valid && pathway) {
      predictPathwayFit({ level, group, gpa, interest: level === "SSC" ? "" : pathway.title, location: "" }, pathway)
        .then(result => { if (active) setScore(result.score); })
        .catch(() => { if (active) setFailed(true); });
    }
    return () => { active = false; };
  }, [valid, pathway, level, group, gpa]);
  if (!valid || !pathway) return null;
  return <aside className="mt-4 rounded-xl bg-teal-50 p-3 text-sm" aria-live="polite">
    <strong>{text("On-device pathway fit", "ডিভাইসে গণনা করা পথের মিল")}</strong>
    <p>{pathway.title} · {failed ? text("Model unavailable", "মডেল চালু হয়নি") : score === null ? "…" : `${score}/100`}</p>
    <small>{text("Exploratory score. Check the official rules for eligibility.", "এটি পথ বাছাইয়ের সহায়ক স্কোর। ভর্তির যোগ্যতা অফিসিয়াল নিয়মে যাচাই করুন।")}</small>
  </aside>;
}
