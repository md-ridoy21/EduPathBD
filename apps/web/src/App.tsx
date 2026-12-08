import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Link, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  Bot,
  CalendarDays,
  ChevronRight,
  Compass,
  FileCheck2,
  GraduationCap,
  Heart,
  Home,
  Languages,
  LoaderCircle,
  Menu,
  MessageCircle,
  LogOut,
  ShieldCheck,
  Sparkles,
  Target,
  UserRound,
  X
} from "lucide-react";
import { ReminderCenter } from "./components/ReminderCenter";
import { NetworkStatusBanner, SectionLoader } from "./components/AppStatus";
import { PathwayFit } from "./components/PathwayFit";
import { activateDeadlineReminders, clearAllDeadlineReminders } from "./lib/reminders";
import { signOutFirebaseUser } from "./lib/firebase";
import { apiRequest } from "./lib/api";
import { useLocale } from "./lib/locale";
import type { AppSession } from "./types/auth";

const AuthModal = lazy(() => import("./components/AuthModal").then((module) => ({ default: module.AuthModal })));
const AdmissionWorkspace = lazy(() => import("./components/AdmissionWorkspace").then((module) => ({ default: module.AdmissionWorkspace })));
const AdminDashboard = lazy(() => import("./components/AdminDashboard").then((module) => ({ default: module.AdminDashboard })));
const CommunityHub = lazy(() => import("./components/CommunityHub").then((module) => ({ default: module.CommunityHub })));
const MediaMapHub = lazy(() => import("./components/MediaMapHub").then((module) => ({ default: module.MediaMapHub })));
const AiGuidanceHub = lazy(() => import("./components/AiGuidanceHub").then((module) => ({ default: module.AiGuidanceHub })));
const DeviceCheckModal = lazy(() => import("./components/DeviceCheckModal").then((module) => ({ default: module.DeviceCheckModal })));
const AccountCenter = lazy(() => import("./components/AccountCenter").then((module) => ({ default: module.AccountCenter })));

type Profile = {
  level: string;
  group: string;
  sscGpa: string;
  hscGpa: string;
  graduationCgpa: string;
  districtId: string;
  districtCode: string;
  scope: "UPAZILA" | "DISTRICT" | "NATIONWIDE" | "INTERNATIONAL";
  gradePhysics: string;
  gradeChemistry: string;
  gradeMath: string;
  gradeBiology: string;
  gender: string;
  targetPathway: string;
};

type CloudProfile = { 
  level: "SSC" | "HSC" | "Diploma" | "Undergraduate" | "Graduate"; 
  group: "Science" | "Business Studies" | "Humanities" | "Vocational"; 
  sscGpa: number; 
  hscGpa: number; 
  graduationCgpa?: number; 
  location: string; 
  interest?: string;
  subjectResults?: Record<string, number>;
  homeDistrictId?: string; 
  preferredScope?: Profile["scope"]; 
  profileCompleted: number; 
  updatedAt: string 
};

type UpazilaOption = { id: string; code: string; slug: string; name: string; nameBn: string };
type DistrictOption = { id: string; code: string; slug: string; name: string; nameBn: string; upazilas: UpazilaOption[] };
type DivisionOption = { id: string; code: string; slug: string; name: string; nameBn: string; districts: DistrictOption[] };
type NationwideMatch = { rankScore: number; eligibility: "ELIGIBLE" | "NEEDS_VERIFICATION"; dataConfidence: "HIGH" | "MEDIUM" | "LOW"; reasons: string[]; program: { id: string; name: string; level: string; pathwayCategory: string; sourceUrl?: string; institution: { id: string; name: string; district: string; upazila?: string; sourceUrl?: string } } };
type RecommendationResponse = { engine: string; scopeApplied: string; candidatesEvaluated: number; matchesFound: number; matches: NationwideMatch[]; caveats: string[] };
type ProfileSyncState = "local" | "loading" | "saving" | "synced" | "error";

const CGPA_STAGES = ["Diploma", "Undergraduate", "Graduate"];

const toNum = (v: string): number | undefined => (v.trim() === "" ? undefined : Number(v));
const validGpa = (v: number | undefined, max = 5): v is number => v !== undefined && Number.isFinite(v) && v >= 1 && v <= max;

const initialProfile: Profile = {
  level: "HSC",
  group: "Science",
  sscGpa: "",
  hscGpa: "",
  graduationCgpa: "",
  districtId: "",
  districtCode: "",
  scope: "NATIONWIDE",
  gradePhysics: "",
  gradeChemistry: "",
  gradeMath: "",
  gradeBiology: "",
  gender: "",
  targetPathway: "Engineering"
};

const profileStorageKey = "edupath_pathway_profile";

function loadProfile(): Profile {
  try {
    const loaded = { ...initialProfile, ...(JSON.parse(localStorage.getItem(profileStorageKey) || "{}") as Partial<Profile>) } as Profile;
    return {
      ...loaded,
      scope: loaded.scope === "INTERNATIONAL" ? "NATIONWIDE" : loaded.scope,
      gender: loaded.gender === "Male" || loaded.gender === "Female" ? loaded.gender : ""
    };
  } catch {
    return initialProfile;
  }
}

function loadStoredSession(): AppSession | null {
  try {
    const saved = localStorage.getItem("edupath_session");
    if (!saved) return null;
    const session = JSON.parse(saved) as AppSession;
    const payloadPart = session.token?.split(".")[1];
    if (!payloadPart) throw new Error("Malformed session token");
    const normalized = payloadPart.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(payloadPart.length / 4) * 4, "=");
    const payload = JSON.parse(atob(normalized)) as { exp?: number };
    if (!payload.exp || payload.exp * 1000 <= Date.now() + 5_000) throw new Error("Expired session token");
    return session;
  } catch {
    localStorage.removeItem("edupath_session");
    return null;
  }
}

// গ্রেড-পয়েন্ট: HSC/SSC (৫.০০ স্কেল)
const GRADE_OPTIONS = [
  { label: "A+ (5.00)", value: "5" },
  { label: "A (4.00)", value: "4" },
  { label: "A- (3.50)", value: "3.5" },
  { label: "B (3.00)", value: "3" },
  { label: "C (2.00)", value: "2" },
  { label: "D (1.00)", value: "1" },
  { label: "F (0.00)", value: "0" }
];

// বিষয়ের নাম ঠিক এই বানানে রুলের minimumSubjectGrades-এর সাথে মিলতে হবে
function buildSubjectResults(p: Profile) {
  const pairs: Array<[string, string]> =
    p.targetPathway === "Engineering"
      ? [["Physics", p.gradePhysics], ["Chemistry", p.gradeChemistry], ["Higher Mathematics", p.gradeMath]]
      : p.targetPathway === "Medical"
        ? [["Biology", p.gradeBiology], ["Chemistry", p.gradeChemistry]]
        : [];
  const results: Record<string, number> = {};
  for (const [subject, grade] of pairs) {
    const value = toNum(grade);
    if (value !== undefined) results[subject] = value;
  }
  return results;
}

function buildRecommendationBody(p: Profile) {
  const isSsc = p.level === "SSC";
  const isHsc = p.level === "HSC";
  return {
    stage: p.level.toUpperCase(),
    group: p.group.toUpperCase().replaceAll(" ", "_"),
    sscGpa: toNum(p.sscGpa),
    scope: isSsc ? "DISTRICT" : "NATIONWIDE",
    districtCode: p.districtCode || undefined,
    interests: isHsc ? [p.targetPathway] : [],
    limit: 50,
    ...(!isSsc ? { hscGpa: toNum(p.hscGpa) } : {}),
    ...(CGPA_STAGES.includes(p.level) ? { graduationCgpa: toNum(p.graduationCgpa) } : {}),
    ...(isSsc && (p.gender === "Male" || p.gender === "Female") ? { gender: p.gender.toUpperCase() } : {}),
    ...(isHsc ? { subjectResults: buildSubjectResults(p) } : {})
  };
}

const fadeUp = {
  hidden: { opacity: 0, y: 18 },
  visible: { opacity: 1, y: 0 }
};

function App() {
  const { locale, setLocale, text } = useLocale();
  const location = useLocation();
  const onInstitutions = location.pathname === "/institutions" && location.hash !== "#deadlines";
  const onPlan = location.pathname === "/institutions" && location.hash === "#deadlines";
  const [catalogRevision, setCatalogRevision] = useState(0);
  const navigate = useNavigate();
  const [mobileMenu, setMobileMenu] = useState(false);
  const [profile, setProfile] = useState(loadProfile);
  const [showResults, setShowResults] = useState(false);
  const [eligibilityLoading, setEligibilityLoading] = useState(false);
  const [eligibilityError, setEligibilityError] = useState("");
  const [programRecommendations, setProgramRecommendations] = useState<RecommendationResponse | null>(null);
  const [locations, setLocations] = useState<DivisionOption[]>([]);
  const [authOpen, setAuthOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [deviceCheckOpen, setDeviceCheckOpen] = useState(false);
  const [reminderCenterOpen, setReminderCenterOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [profileSyncState, setProfileSyncState] = useState<ProfileSyncState>("local");
  const profileSyncUserRef = useRef<string | null>(null);
  const [appMessage, setAppMessage] = useState("");
  const [session, setSession] = useState<AppSession | null>(loadStoredSession);

  const [lastQuery, setLastQuery] = useState("");
  const [showAllGroups, setShowAllGroups] = useState(false);
  const lastSavedRef = useRef("");

  const districtOptions = locations.flatMap((division) => division.districts);
  const selectedDistrict = districtOptions.find((district) => district.code === profile.districtCode || district.id === profile.districtId);

  const profileError = useMemo(() => {
    if (!validGpa(toNum(profile.sscGpa))) return text("Enter your SSC GPA (1.00 to 5.00).", "SSC জিপিএ দিন (১.০০ থেকে ৫.০০)।");
    if (profile.level === "HSC" && !validGpa(toNum(profile.hscGpa))) return text("Enter your HSC GPA (1.00 to 5.00).", "HSC জিপিএ দিন (১.০০ থেকে ৫.০০)।");
    if (profile.level === "HSC" && profile.targetPathway === "Engineering" && [profile.gradePhysics, profile.gradeChemistry, profile.gradeMath].some((grade) => toNum(grade) === undefined)) return text("Select your Physics, Chemistry and Higher Math grades.", "পদার্থবিজ্ঞান, রসায়ন ও উচ্চতর গণিতের গ্রেড বাছুন।");
    if (profile.level === "HSC" && profile.targetPathway === "Medical" && [profile.gradeBiology, profile.gradeChemistry].some((grade) => toNum(grade) === undefined)) return text("Select your Biology and Chemistry grades.", "জীববিজ্ঞান ও রসায়নের গ্রেড বাছুন।");
    if (CGPA_STAGES.includes(profile.level) && !validGpa(toNum(profile.graduationCgpa), 4)) return text("Enter your latest CGPA (1.00 to 4.00).", "সর্বশেষ CGPA দিন (১.০০ থেকে ৪.০০)।");
    if (profile.level === "SSC" && !profile.districtCode) return text("Select your home district.", "নিজের জেলা নির্বাচন করুন।");
    return "";
  }, [profile, text]);

  const canSubmit = profileError === "";
  const resultsStale = showResults && lastQuery !== JSON.stringify(buildRecommendationBody(profile));

  // ফলাফল প্রতিষ্ঠান অনুযায়ী গ্রুপ: একই নোট বারবার না দেখিয়ে একবার দেখানো হয়
  const groupedMatches = useMemo(() => {
    const groups = new Map<string, { institution: NationwideMatch["program"]["institution"]; matches: NationwideMatch[] }>();
    for (const match of programRecommendations?.matches ?? []) {
      const key = match.program.institution.id;
      const group = groups.get(key) ?? { institution: match.program.institution, matches: [] };
      group.matches.push(match);
      groups.set(key, group);
    }
    return [...groups.values()].map((group) => {
      const isNote = (reason: string) => reason.startsWith("Note: ");
      const shared = group.matches[0].reasons.filter((reason) => !isNote(reason) && group.matches.every((match) => match.reasons.includes(reason)));
      const noteMap = new Map<string, string[]>();
      for (const match of group.matches) {
        for (const reason of match.reasons) {
          if (isNote(reason)) noteMap.set(reason, [...(noteMap.get(reason) ?? []), match.program.name]);
        }
      }
      const notes = [...noteMap.entries()].map(([note, programs]) => ({ note: note.replace(/^Note: /, ""), programs }));
      const eligibleCount = group.matches.filter((match) => match.eligibility === "ELIGIBLE").length;
      return { ...group, shared, notes, eligibleCount };
    });
  }, [programRecommendations]);

  useEffect(() => {
    setMobileMenu(false);
    window.scrollTo({ top: 0, behavior: "smooth" }); // পেজ চেঞ্জ হলে স্ক্রল উপরে নিয়ে যাবে
  }, [location.pathname]);

  useEffect(() => {
    if (session) localStorage.setItem("edupath_session", JSON.stringify(session));
    else localStorage.removeItem("edupath_session");
  }, [session]);

  useEffect(() => {
    if (session && authOpen) setAuthOpen(false);
  }, [session, authOpen]);

  useEffect(() => {
    if (!appMessage) return;
    const timeout = window.setTimeout(() => setAppMessage(""), 4000);
    return () => window.clearTimeout(timeout);
  }, [appMessage]);

  useEffect(() => localStorage.setItem(profileStorageKey, JSON.stringify(profile)), [profile]);

  useEffect(() => {
    let cancelled = false;
    const studentSession = session?.user.role === "STUDENT" ? session : null;
    if (!studentSession) {
      profileSyncUserRef.current = null;
      setProfileSyncState("local");
      return () => { cancelled = true; };
    }
    profileSyncUserRef.current = null;
    lastSavedRef.current = "";
    setProfileSyncState("loading");
    apiRequest<{ data: CloudProfile | null }>("/api/me/profile", { token: studentSession.token })
      .then(({ data }) => {
        if (cancelled) return;
        profileSyncUserRef.current = studentSession.user.id;
        if (data) {
          const fmt = (n?: number) => (n && n > 0 ? n.toFixed(2) : "");
          setProfile((current) => ({
            ...current,
            level: data.level,
            group: data.group,
            sscGpa: fmt(data.sscGpa),
            hscGpa: fmt(data.hscGpa),
            graduationCgpa: fmt(data.graduationCgpa),
            districtId: data.homeDistrictId ?? "",
            districtCode: "",
            targetPathway: data.interest && ["Engineering", "Medical", "General"].includes(data.interest) ? data.interest : current.targetPathway,
            gradePhysics: data.subjectResults?.Physics === undefined ? current.gradePhysics : String(data.subjectResults.Physics),
            gradeChemistry: data.subjectResults?.Chemistry === undefined ? current.gradeChemistry : String(data.subjectResults.Chemistry),
            gradeMath: data.subjectResults?.["Higher Mathematics"] === undefined ? current.gradeMath : String(data.subjectResults["Higher Mathematics"]),
            gradeBiology: data.subjectResults?.Biology === undefined ? current.gradeBiology : String(data.subjectResults.Biology),
            scope: data.preferredScope ?? current.scope,
          }));
        }
        if (!data) setProfile((current) => ({ ...current }));
        setProfileSyncState("synced");
      })
      .catch(() => { if (!cancelled) setProfileSyncState("error"); });
    return () => { cancelled = true; };
  }, [session?.token, session?.user.id, session?.user.role]);

  useEffect(() => {
    if (!session || session.user.role !== "STUDENT" || profileSyncUserRef.current !== session.user.id) return;

    const sscGpa = toNum(profile.sscGpa);
    const hscGpa = toNum(profile.hscGpa);
    const graduationCgpa = toNum(profile.graduationCgpa);

    if (!validGpa(sscGpa)) return;
    if (hscGpa !== undefined && !validGpa(hscGpa)) return;
    if (graduationCgpa !== undefined && !validGpa(graduationCgpa, 4)) return;

    if (profile.districtId && !selectedDistrict) return;
    const body = JSON.stringify({
      level: profile.level,
      group: profile.group,
      sscGpa, hscGpa: hscGpa ?? 0, graduationCgpa,
      interest: profile.targetPathway || "General",
      location: selectedDistrict?.name ?? "Any district",
      homeDistrictId: profile.districtId || undefined,
      preferredScope: profile.scope,
      subjectResults: profile.level === "HSC" ? buildSubjectResults(profile) : undefined,
    });
    if (body === lastSavedRef.current) return;

    setProfileSyncState("saving");
    const timer = window.setTimeout(() => {
      apiRequest<{ data: CloudProfile }>("/api/me/profile", { method: "PUT", token: session.token, body })
        .then(() => { lastSavedRef.current = body; setProfileSyncState("synced"); })
        .catch(() => setProfileSyncState("error"));
    }, 700);
    return () => window.clearTimeout(timer);
  }, [profile, selectedDistrict?.name, session?.token, session?.user.id, session?.user.role]);

  useEffect(() => {
    if (!profile.districtId || profile.districtCode || !districtOptions.length) return;
    const district = districtOptions.find((item) => item.id === profile.districtId);
    if (district) setProfile((current) => ({ ...current, districtCode: district.code }));
  }, [locations, profile.districtCode, profile.districtId]);

  useEffect(() => activateDeadlineReminders(), []);

  // রুট বদলালে মেনু বন্ধ; #hash থাকলে (যেমন #deadlines) lazy কম্পোনেন্ট লোড হওয়া পর্যন্ত অপেক্ষা করে স্ক্রল
  useEffect(() => {
    setMobileMenu(false);
    if (!location.hash) {
      window.scrollTo({ top: 0 });
      return;
    }
    const id = decodeURIComponent(location.hash.slice(1));
    let frame = 0;
    let attempts = 0;
    const tryScroll = () => {
      const element = document.getElementById(id);
      if (element) {
        window.scrollTo({ top: element.getBoundingClientRect().top + window.scrollY - 88, behavior: "smooth" });
        return;
      }
      if (attempts++ < 300) frame = requestAnimationFrame(tryScroll);
    };
    frame = requestAnimationFrame(tryScroll);
    return () => cancelAnimationFrame(frame);
  }, [location.pathname, location.hash]);

  useEffect(() => {
    apiRequest<{ data: DivisionOption[] }>("/api/locations").then(({ data }) => setLocations(data)).catch(() => setLocations([]));
  }, []);

  useEffect(() => {
    const expired = () => {
      setSession(null);
      setAdminOpen(false);
      setAppMessage(text("Your session expired. Sign in again to continue.", "আপনার সেশন শেষ হয়েছে। চালিয়ে যেতে আবার সাইন ইন করুন।"));
    };
    window.addEventListener("edupath:session-expired", expired);
    return () => window.removeEventListener("edupath:session-expired", expired);
  }, [text]);

  const openDashboard = () => {
    if (!session) setAuthOpen(true);
    else if (session.user.role === "ADMIN" || session.user.role === "MODERATOR") setAdminOpen(true);
    else navigate("/institutions");
  };

  const signOut = async () => {
    await signOutFirebaseUser().catch(() => undefined);
    profileSyncUserRef.current = null;
    setProfileSyncState("local");
    setSession(null);
    setAdminOpen(false);
    setAccountOpen(false);
    setMobileMenu(false);
    setAppMessage(text("Signed out successfully.", "সফলভাবে সাইন আউট হয়েছে।"));
  };

  const handleAccountDeleted = async () => {
    await signOutFirebaseUser().catch(() => undefined);
    await clearAllDeadlineReminders();
    for (const key of [profileStorageKey, "edupath_compare", "edupath_session"]) localStorage.removeItem(key);
    for (let index = localStorage.length - 1; index >= 0; index--) {
      const key = localStorage.key(index);
      if (key?.startsWith("edupath_public_api:")) localStorage.removeItem(key);
    }
    profileSyncUserRef.current = null;
    setProfile(initialProfile);
    setProfileSyncState("local");
    setSession(null);
    setAdminOpen(false);
    setAccountOpen(false);
    setMobileMenu(false);
    setAppMessage(text("Your EduPath account and app data were deleted.", "আপনার EduPath অ্যাকাউন্ট ও app data মুছে ফেলা হয়েছে।"));
  };

  const handleAuthenticated = (nextSession: AppSession) => {
    setAppMessage("");
    setAuthOpen(false);
    setSession(nextSession);
  };

  const generatePathway = async () => {
    if (!canSubmit) { setEligibilityError(profileError); return; }

    const body = buildRecommendationBody(profile);
    setEligibilityLoading(true);
    setEligibilityError("");
    try {
      const result = await apiRequest<RecommendationResponse>("/api/recommendations", {
        method: "POST",
        body: JSON.stringify(body),
      });
      setProgramRecommendations(result);
      setLastQuery(JSON.stringify(body));
      setShowResults(true);
      setShowAllGroups(false);
    } catch (error) {
      setEligibilityError(error instanceof Error ? error.message : text("Check failed. Try again.", "যাচাই ব্যর্থ হয়েছে। আবার চেষ্টা করুন।"));
    } finally {
      setEligibilityLoading(false);
    }
  };

  const renderMatchStatus = (match: NationwideMatch) => {
    if (match.eligibility === "ELIGIBLE") {
      return <span className="inline-block rounded-full px-2.5 py-1 text-[10px] font-black bg-emerald-100 text-emerald-800">{text("Eligible", "যোগ্য")}</span>;
    }
    return <span className="inline-block rounded-full px-2.5 py-1 text-[10px] font-black bg-amber-100 text-amber-800">{text("Needs Verification", "যাচাই প্রয়োজন")}</span>;
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-950">
      <a href="#main-content" className="skip-link">{text("Skip to main content", "মূল কনটেন্টে যান")}</a>
      <NetworkStatusBanner />
      {appMessage && <div role="alert" className="fixed bottom-24 left-1/2 z-[80] flex w-[min(92vw,420px)] -translate-x-1/2 items-center justify-between gap-3 rounded-xl bg-slate-950 px-4 py-3 text-xs font-bold text-white shadow-2xl"><span>{appMessage}</span><button type="button" className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-white/10" onClick={() => setAppMessage("")} aria-label={text("Dismiss message", "বার্তা বন্ধ করুন")}><X size={15} /></button></div>}
      
      <header className="app-header sticky z-50 border-b border-white/10 bg-[#071b2e]/95 text-white backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
          <Link className="flex items-center gap-3" to="/" aria-label="EduPath BD home">
            <span className="grid size-10 place-items-center rounded-2xl bg-gradient-to-br from-emerald-300 to-cyan-400 text-[#071b2e] shadow-lg shadow-cyan-500/20">
              <GraduationCap size={23} strokeWidth={2.2} />
            </span>
            <span>
              <strong className="block text-base tracking-tight">EduPath BD</strong>
              <small className="block text-[10px] font-medium uppercase tracking-[0.22em] text-cyan-100/70">{text("Plan with confidence", "আত্মবিশ্বাসের সাথে পরিকল্পনা")}</small>
            </span>
          </Link>

          <nav className="hidden items-center gap-5 text-sm font-medium text-slate-200 lg:flex">
            <Link className={`transition hover:text-emerald-300 ${location.pathname === '/eligibility' ? 'text-emerald-300 font-bold' : ''}`} to="/eligibility">{text("Eligibility", "যোগ্যতা")}</Link>
            <Link className={`transition hover:text-emerald-300 ${onInstitutions ? 'text-emerald-300 font-bold' : ''}`} to="/institutions">{text("Institutions", "প্রতিষ্ঠান")}</Link>
            <Link className={`transition hover:text-emerald-300 ${onPlan ? 'text-emerald-300 font-bold' : ''}`} to="/institutions#deadlines">{text("Deadlines", "সময়সীমা")}</Link>
            <Link className={`transition hover:text-emerald-300 ${location.pathname === '/media' ? 'text-emerald-300 font-bold' : ''}`} to="/media">{text("Campus media", "ক্যাম্পাস মিডিয়া")}</Link>
            <Link className={`transition hover:text-emerald-300 ${location.pathname === '/ai' ? 'text-emerald-300 font-bold' : ''}`} to="/ai">{text("Edu AI", "Edu AI")}</Link>
            <Link className={`transition hover:text-emerald-300 ${location.pathname === '/community' ? 'text-emerald-300 font-bold' : ''}`} to="/community">{text("Community", "কমিউনিটি")}</Link>
          </nav>

          <div className="hidden items-center gap-3 lg:flex">
            <button type="button" onClick={() => setLocale(locale === "en" ? "bn" : "en")} className="inline-flex h-11 items-center gap-2 rounded-full border border-white/15 px-3 text-xs font-black text-slate-200 transition hover:border-emerald-300 hover:text-emerald-300"><Languages size={17} />{locale === "en" ? "বাংলা" : "EN"}</button>
            <button type="button" aria-label={text("Deadline reminders", "ডেডলাইন রিমাইন্ডার")} onClick={() => setReminderCenterOpen(true)} className="grid size-11 place-items-center rounded-full border border-white/15 text-slate-200 transition hover:border-emerald-300 hover:text-emerald-300"><Bell size={18} /></button>
            {session && <button type="button" data-testid="desktop-account-action" aria-label={text("Account & privacy", "অ্যাকাউন্ট ও প্রাইভেসি")} onClick={() => setAccountOpen(true)} className="grid size-11 place-items-center rounded-full border border-white/15 text-slate-200 transition hover:border-cyan-300 hover:text-cyan-300"><UserRound size={17} /></button>}
            {session && <button type="button" aria-label={text("Sign out", "সাইন আউট")} onClick={() => { void signOut(); }} className="grid size-11 place-items-center rounded-full border border-white/15 text-slate-200 transition hover:border-rose-300 hover:text-rose-300"><LogOut size={17} /></button>}
            <button type="button" data-testid="desktop-auth-action" onClick={openDashboard} className="min-h-11 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#071b2e] transition hover:bg-emerald-200">{session ? (session.user.role === "STUDENT" ? session.user.displayName : text("Admin dashboard", "অ্যাডমিন ড্যাশবোর্ড")) : text("Sign in", "সাইন ইন")}</button>
          </div>

          <button type="button" data-testid="mobile-navigation-toggle" aria-label={text("Navigation", "নেভিগেশন")} aria-expanded={mobileMenu} className="grid size-11 touch-manipulation place-items-center rounded-xl border border-white/15 transition active:scale-95 lg:hidden" onClick={() => setMobileMenu((open) => !open)}>
            {mobileMenu ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
        {mobileMenu && (
          <div className="border-t border-white/10 px-4 py-4 lg:hidden">
            <nav className="grid gap-2 text-sm text-slate-200">
              <Link className="flex min-h-11 items-center rounded-xl px-3 py-2 hover:bg-white/10" to="/eligibility">{text("Eligibility", "যোগ্যতা")}</Link>
              <Link className="flex min-h-11 items-center rounded-xl px-3 py-2 hover:bg-white/10" to="/institutions">{text("Institutions", "প্রতিষ্ঠান")}</Link>
              <Link className="flex min-h-11 items-center rounded-xl px-3 py-2 hover:bg-white/10" to="/institutions#deadlines">{text("Deadlines", "সময়সীমা")}</Link>
              <Link className="flex min-h-11 items-center rounded-xl px-3 py-2 hover:bg-white/10" to="/media">{text("Campus map, video and audio", "ক্যাম্পাস ম্যাপ, ভিডিও ও অডিও")}</Link>
              <Link className="flex min-h-11 items-center rounded-xl px-3 py-2 hover:bg-white/10" to="/ai">{text("Edu AI guide", "Edu AI গাইড")}</Link>
              <Link className="flex min-h-11 items-center rounded-xl px-3 py-2 hover:bg-white/10" to="/community">{text("Community", "কমিউনিটি")}</Link>
              <button type="button" onClick={() => { setLocale(locale === "en" ? "bn" : "en"); setMobileMenu(false); }} className="mt-2 flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-3 py-2.5 text-left font-bold"><Languages size={16} />{locale === "en" ? "বাংলায় দেখুন" : "View in English"}</button>
              <button type="button" onClick={() => { setMobileMenu(false); setReminderCenterOpen(true); }} className="mt-2 flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-3 py-2.5 text-left font-bold"><Bell size={16} />{text("Deadline reminders", "ডেডলাইন রিমাইন্ডার")}</button>
              <button type="button" data-testid="mobile-auth-action" onClick={() => { setMobileMenu(false); openDashboard(); }} className="mt-2 min-h-11 rounded-xl bg-white px-3 py-2.5 text-left font-bold text-[#071b2e]">{session ? (session.user.role === "STUDENT" ? text("Open admission workspace", "অ্যাডমিশন ওয়ার্কস্পেস খুলুন") : text("Open admin dashboard", "অ্যাডমিন ড্যাশবোর্ড খুলুন")) : text("Sign in / Register", "সাইন ইন / রেজিস্টার")}</button>
              {session && <button type="button" data-testid="mobile-account-action" onClick={() => { setMobileMenu(false); setAccountOpen(true); }} className="mt-2 flex min-h-11 items-center gap-2 rounded-xl border border-cyan-300/30 px-3 py-2.5 text-left font-bold text-cyan-100"><UserRound size={16} />{text("Account & privacy", "অ্যাকাউন্ট ও প্রাইভেসি")}</button>}
              {session && <button type="button" onClick={() => { void signOut(); }} className="mt-2 flex min-h-11 items-center gap-2 rounded-xl border border-rose-300/40 bg-rose-400/10 px-3 py-2.5 text-left font-bold text-rose-100"><LogOut size={16} />{text("Sign out", "সাইন আউট")}</button>}
            </nav>
          </div>
        )}
      </header>

      <main id="main-content" tabIndex={-1} className="min-h-[80vh]">
        <Routes>
          {/* Home Page */}
          <Route path="/" element={
            <section className="relative overflow-hidden bg-[#071b2e] text-white min-h-[90vh] flex items-center">
              <div className="hero-grid absolute inset-0 opacity-30" />
              <div className="absolute -left-24 top-32 size-72 rounded-full bg-cyan-400/15 blur-3xl" />
              <div className="absolute -right-16 top-8 size-80 rounded-full bg-emerald-300/10 blur-3xl" />
              <div className="relative mx-auto grid max-w-7xl gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-[1.08fr_.92fr] lg:items-center lg:px-8 lg:py-28">
                <motion.div initial="hidden" animate="visible" variants={fadeUp} transition={{ duration: 0.55 }}>
                  <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-emerald-300/30 bg-emerald-300/10 px-3.5 py-2 text-xs font-semibold text-emerald-200">
                    <Sparkles size={14} /> {text("AI-powered guidance for Bangladesh", "বাংলাদেশের জন্য AI-চালিত গাইডেন্স")}
                  </div>
                  <h1 className="max-w-3xl text-4xl font-black leading-[1.08] tracking-[-0.035em] sm:text-5xl lg:text-6xl">
                    {text("Your education journey,", "তোমার শিক্ষা যাত্রা,")}
                    <span className="text-gradient block">{text("planned around you.", "পরিকল্পিত তোমাকে ঘিরে।")}</span>
                  </h1>
                  <p className="mt-6 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">
                    {text("Check eligibility, compare institutions and turn your academic goals into a clear, trackable pathway.", "যোগ্যতা যাচাই করো, প্রতিষ্ঠান তুলনা করো এবং শিক্ষার লক্ষ্যকে স্পষ্ট ও ট্র্যাকযোগ্য পরিকল্পনায় রূপ দাও।")}
                  </p>
                  <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                    <Link className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-300 px-6 py-3.5 text-sm font-black text-[#071b2e] shadow-xl shadow-emerald-500/10 transition hover:-translate-y-0.5 hover:bg-emerald-200" to="/eligibility">
                      {text("Check my eligibility", "আমার যোগ্যতা যাচাই করুন")} <ChevronRight size={17} />
                    </Link>
                  </div>
                </motion.div>
              </div>
            </section>
          } />

          {/* Eligibility Page */}
          <Route path="/eligibility" element={
            <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
              <SectionHeading eyebrow={text("Start with your profile", "প্রোফাইল দিয়ে শুরু করুন")} title={text("Find pathways you are eligible for", "তোমার যোগ্য শিক্ষার পথ খুঁজে নাও")} text={text("A verified rules engine checks your academic profile first. AI then explains the best-fit options in simple language.", "Verified rules engine প্রথমে তোমার academic profile যাচাই করে। এরপর AI সহজ ভাষায় সবচেয়ে উপযুক্ত অপশনগুলো ব্যাখ্যা করে।")} />
              <div className="mt-10 grid gap-6 lg:grid-cols-[.92fr_1.08fr]">
                <div className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field label={text("Current stage", "বর্তমান শিক্ষাস্তর")}>
                      <select value={profile.level} onChange={(event) => { const level = event.target.value; setProfile({ ...profile, level, scope: level === "SSC" ? "DISTRICT" : "NATIONWIDE" }); }}><option value="SSC">SSC</option><option value="HSC">HSC</option><option value="Diploma">{text("Diploma", "ডিপ্লোমা")}</option><option value="Undergraduate">{text("Undergraduate", "স্নাতক")}</option><option value="Graduate">{text("Graduate", "স্নাতকোত্তর")}</option></select>
                    </Field>
                    <Field label={text("Academic group", "শিক্ষা বিভাগ")}>
                      <select value={profile.group} onChange={(event) => setProfile({ ...profile, group: event.target.value })}><option value="Science">{text("Science", "বিজ্ঞান")}</option><option value="Business Studies">{text("Business Studies", "ব্যবসায় শিক্ষা")}</option><option value="Humanities">{text("Humanities", "মানবিক")}</option><option value="Vocational">{text("Vocational", "ভোকেশনাল")}</option></select>
                    </Field>
                    
                    {profile.level === "SSC" && (
                      <Field label={text("Your gender (hides girls-only or boys-only colleges)", "তোমার জেন্ডার (শুধু মেয়েদের/ছেলেদের কলেজ বাদ দিতে)")}>
                        <select value={profile.gender} onChange={(event) => setProfile({ ...profile, gender: event.target.value })}>
                          <option value="">{text("Show all colleges", "সব কলেজ দেখাও")}</option>
                          <option value="Male">{text("Boy", "ছেলে")}</option>
                          <option value="Female">{text("Girl", "মেয়ে")}</option>
                        </select>
                      </Field>
                    )}

                    <Field label={text("SSC GPA (excl. 4th subject)", "SSC জিপিএ (৪র্থ বিষয় বাদে)")}>
                      <input type="number" min="0" max="5" step="0.01" value={profile.sscGpa} onChange={(event) => setProfile({ ...profile, sscGpa: event.target.value })} placeholder="e.g. 4.75" />
                    </Field>
                    

                    {profile.level === "HSC" && (
                      <>
                        <Field label={text("HSC GPA", "HSC জিপিএ")}>
                          <input type="number" min="0" max="5" step="0.01" value={profile.hscGpa} onChange={(event) => setProfile({ ...profile, hscGpa: event.target.value })} placeholder="e.g. 4.80" />
                        </Field>
                        <Field label={text("Target Pathway", "লক্ষ্য")}>
                          <select value={profile.targetPathway} onChange={(event) => setProfile({ ...profile, targetPathway: event.target.value })}>
                            <option value="Engineering">{text("Engineering", "ইঞ্জিনিয়ারিং")}</option>
                            <option value="Medical">{text("Medical", "মেডিকেল")}</option>
                            <option value="General">{text("General University", "সাধারণ বিশ্ববিদ্যালয়")}</option>
                          </select>
                        </Field>

                        {profile.targetPathway === "Engineering" && (
                          <div className="sm:col-span-2">
                            <div className="grid grid-cols-3 gap-3">
                              <GradeField label={text("Physics", "পদার্থবিজ্ঞান")} value={profile.gradePhysics} onChange={(value) => setProfile({ ...profile, gradePhysics: value })} placeholder={text("Grade", "গ্রেড")} />
                              <GradeField label={text("Chemistry", "রসায়ন")} value={profile.gradeChemistry} onChange={(value) => setProfile({ ...profile, gradeChemistry: value })} placeholder={text("Grade", "গ্রেড")} />
                              <GradeField label={text("Higher Math", "উচ্চতর গণিত")} value={profile.gradeMath} onChange={(value) => setProfile({ ...profile, gradeMath: value })} placeholder={text("Grade", "গ্রেড")} />
                            </div>
                            <p className="mt-2 text-[11px] leading-5 text-slate-500">{text("Some universities, such as BUET, require a separate A+ in each of these subjects.", "BUET-এর মতো কিছু বিশ্ববিদ্যালয় এই তিন বিষয়ের প্রতিটায় আলাদা A+ চায়।")}</p>
                          </div>
                        )}

                        {profile.targetPathway === "Medical" && (
                          <div className="sm:col-span-2 grid grid-cols-2 gap-3">
                            <GradeField label={text("Biology", "জীববিজ্ঞান")} value={profile.gradeBiology} onChange={(value) => setProfile({ ...profile, gradeBiology: value })} placeholder={text("Grade", "গ্রেড")} />
                            <GradeField label={text("Chemistry", "রসায়ন")} value={profile.gradeChemistry} onChange={(value) => setProfile({ ...profile, gradeChemistry: value })} placeholder={text("Grade", "গ্রেড")} />
                          </div>
                        )}
                      </>
                    )}

                    {["Diploma", "Undergraduate", "Graduate"].includes(profile.level) && <Field label={text("Latest CGPA (out of 4)", "সর্বশেষ CGPA (৪-এর মধ্যে)")}>
                      <input type="number" min="0" max="4" step="0.01" value={profile.graduationCgpa} onChange={(event) => setProfile({ ...profile, graduationCgpa: event.target.value })} placeholder="e.g. 3.50" />
                    </Field>}
                    
                    <Field label={text("Home district", "নিজের জেলা")}>
                      <select value={profile.districtCode} onChange={(event) => { const district = districtOptions.find((item) => item.code === event.target.value); setProfile((p) => ({ ...p, districtCode: district?.code ?? "", districtId: district?.id ?? "" })); }}>
                        <option value="">{text("Select district", "জেলা নির্বাচন করুন")}</option>
                        {districtOptions.map((district) => <option key={district.code} value={district.code}>{locale === "bn" ? district.nameBn : district.name}</option>)}
                      </select>
                    </Field>
                  </div>
                  
                  {session?.user.role === "STUDENT" && <div className={`mt-5 flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-[11px] font-bold ${profileSyncState === "error" ? "bg-rose-50 text-rose-700" : "bg-cyan-50 text-cyan-800"}`}><span>{text("Cloud profile", "ক্লাউড প্রোফাইল")}</span><span>{profileSyncState === "synced" ? text("Synced", "সিঙ্ক হয়েছে") : profileSyncState === "saving" ? text("Saving…", "সংরক্ষণ হচ্ছে…") : profileSyncState === "loading" ? text("Loading…", "লোড হচ্ছে…") : profileSyncState === "error" ? text("Retry on next change", "পরের পরিবর্তনে আবার চেষ্টা হবে") : text("Local", "লোকাল")}</span></div>}
                  
                  <button type="button" disabled={eligibilityLoading || !canSubmit} className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#071b2e] px-5 py-3.5 text-sm font-black text-white transition hover:bg-[#0d3655] disabled:cursor-not-allowed disabled:opacity-70" onClick={generatePathway}>
                    {eligibilityLoading ? <LoaderCircle className="animate-spin" size={17} /> : <Sparkles size={17} />} {eligibilityLoading ? text("Checking verified rules…", "যাচাইকৃত নিয়ম দেখা হচ্ছে…") : text("Generate my pathway", "আমার শিক্ষার পথ তৈরি করুন")}
                  </button>
                  
                  <PathwayFit level={profile.level} group={profile.group} gpa={profile.level === "SSC" ? profile.sscGpa : profile.hscGpa} target={profile.targetPathway} />
                  {!canSubmit && <p className="mt-2 text-center text-xs text-slate-500">{profileError}</p>}
                  {eligibilityError && <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-center text-xs font-semibold text-rose-700">{eligibilityError}</p>}
                  
                  <p className="mt-3 text-center text-[11px] leading-5 text-slate-500">
                    {text("Eligibility is checked against verified rules. Confirm with the official circular before applying.", "যোগ্যতা যাচাইকৃত নিয়ম মিলিয়ে দেখা হয়। আবেদনের আগে অফিসিয়াল সার্কুলার দেখে নিন।")}
                  </p>
                </div>

                <div className="min-h-[420px] rounded-[2rem] bg-[#eaf7f5] p-5 sm:p-7">
                  {!showResults ? (
                    <div className="grid h-full min-h-[360px] place-items-center text-center">
                      <div className="max-w-sm">
                        <span className="mx-auto grid size-16 place-items-center rounded-3xl bg-white text-teal-700 shadow-sm"><Compass size={28} /></span>
                        <h3 className="mt-5 text-xl font-black">{text("Your recommendations will appear here", "তোমার সুপারিশগুলো এখানে দেখা যাবে")}</h3>
                        <p className="mt-2 text-sm leading-6 text-slate-600">{text("Complete the profile to see colleges and programs you are eligible for.", "প্রোফাইল পূরণ করলে তোমার যোগ্য কলেজ ও প্রোগ্রাম এখানে দেখা যাবে।")}</p>
                      </div>
                    </div>
                  ) : (
                    <motion.div initial="hidden" animate="visible" variants={fadeUp}>
                      <div className="flex items-center justify-between gap-4">
                        <div><span className="text-xs font-bold uppercase tracking-wider text-teal-700">{text("Your result", "তোমার ফলাফল")}</span><h3 className="mt-1 text-2xl font-black">{text("Verified study matches", "যাচাইকৃত পড়াশোনার মিল")}</h3></div>
                        <span className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-teal-700">{programRecommendations?.matchesFound ?? 0} {text("matches", "মিল")}</span>
                      </div>
                      
                      {resultsStale && (
                        <p role="status" className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">
                          {text("Your profile changed. Generate again to update.", "প্রোফাইল বদলেছে। নতুন ফল পেতে আবার বাটন চাপুন।")}
                        </p>
                      )}

                      {programRecommendations && <p className="mt-2 text-[11px] text-slate-500">{text(`Scope: ${programRecommendations.scopeApplied} · ${programRecommendations.candidatesEvaluated} verified programs evaluated`, `পরিসর: ${programRecommendations.scopeApplied} · ${programRecommendations.candidatesEvaluated}টি যাচাইকৃত প্রোগ্রাম দেখা হয়েছে`)} · {programRecommendations.engine}</p>}
                      
                      <div className="mt-5 grid gap-3">
                        {groupedMatches.slice(0, showAllGroups ? groupedMatches.length : 4).map((group, index) => (
                          <motion.article key={group.institution.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.05 }} className="rounded-2xl border border-white bg-white p-4 shadow-sm">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <h4 className="font-black">{group.institution.name}</h4>
                                <p className="mt-1 text-xs text-slate-500">{group.institution.upazila ? `${group.institution.upazila}, ` : ""}{group.institution.district}</p>
                              </div>
                              <span className={`inline-block shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black ${group.eligibleCount > 0 ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                                {group.eligibleCount > 0 ? text(`Eligible for ${group.eligibleCount} of ${group.matches.length}`, `${group.matches.length}টির মধ্যে ${group.eligibleCount}টিতে যোগ্য`) : text("Needs Verification", "যাচাই প্রয়োজন")}
                              </span>
                            </div>
                            {group.shared.length > 0 && <p className="mt-3 text-xs leading-5 text-slate-600">{group.shared.join(" · ")}</p>}

                            {group.notes.length > 0 && (
                              <details className="mt-3 rounded-xl bg-slate-50 p-3">
                                <summary className="cursor-pointer text-xs font-black text-teal-700">{text("Requirements and dates", "শর্ত ও তারিখ")}</summary>
                                <div className="mt-2 grid gap-3">
                                  {group.notes.map((item) => (
                                    <div key={item.note}>
                                      <p className="text-[11px] font-bold text-slate-700">{item.programs.length === group.matches.length ? text("All programs", "সব প্রোগ্রাম") : item.programs.join(", ")}</p>
                                      <p className="mt-1 text-xs leading-5 text-slate-600">{item.note}</p>
                                    </div>
                                  ))}
                                </div>
                              </details>
                            )}

                            <details className="mt-2 rounded-xl bg-slate-50 p-3">
                              <summary className="cursor-pointer text-xs font-black text-teal-700">{text(`Programs (${group.matches.length})`, `প্রোগ্রাম (${group.matches.length}টি)`)}</summary>
                              <ul className="mt-2 grid gap-2">
                                {group.matches.map((match) => (
                                  <li key={match.program.id} className="flex items-center justify-between gap-3 text-xs">
                                    <span className="font-bold text-slate-800">{match.program.name}</span>
                                    {renderMatchStatus(match)}
                                  </li>
                                ))}
                              </ul>
                            </details>

                            {(group.matches[0].program.sourceUrl || group.institution.sourceUrl) && <a href={group.matches[0].program.sourceUrl || group.institution.sourceUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-11 items-center gap-1 text-[10px] font-black text-teal-700">{text("Open official source", "অফিসিয়াল উৎস খুলুন")} <ChevronRight size={12} /></a>}
                          </motion.article>
                        ))}
                        {groupedMatches.length > 4 && (
                          <button type="button" onClick={() => setShowAllGroups((value) => !value)} className="min-h-11 rounded-2xl border border-teal-200 bg-white px-4 py-2 text-xs font-black text-teal-700">
                            {showAllGroups ? text("Show fewer", "কম দেখান") : text(`Show ${groupedMatches.length - 4} more institutions`, `আরও ${groupedMatches.length - 4}টি প্রতিষ্ঠান দেখুন`)}
                          </button>
                        )}
                        {programRecommendations && !programRecommendations.matches.length && <div className="rounded-2xl bg-white p-5 text-sm leading-6 text-slate-600">{text("No verified record currently matches this exact profile and location. EduPath will not fill the gap with unrelated institutions; import or verify the relevant official catalog first.", "এই নির্দিষ্ট প্রোফাইল ও অবস্থানের সাথে বর্তমানে কোনো যাচাইকৃত রেকর্ড মেলেনি। EduPath সম্পর্কহীন প্রতিষ্ঠান দেখাবে না; আগে সংশ্লিষ্ট অফিসিয়াল ক্যাটালগ import বা verify করতে হবে।")}</div>}
                      </div>
                    </motion.div>
                  )}
                </div>
              </div>
            </section>
          } />

          {/* Institutions Page (AdmissionWorkspace) */}
          <Route path="/institutions" element={
            <div className="py-10">
              <Suspense fallback={<SectionLoader />}>
                <AdmissionWorkspace session={session} refreshKey={catalogRevision} onRequireAuth={() => setAuthOpen(true)} />
              </Suspense>
            </div>
          } />

          {/* Media & Maps Page */}
          <Route path="/media" element={
            <div className="py-10">
              <Suspense fallback={<SectionLoader />}>
                <MediaMapHub session={session} onRequireAuth={() => setAuthOpen(true)} />
              </Suspense>
            </div>
          } />

          {/* Community Page */}
          <Route path="/community" element={
            <div className="py-10">
              <Suspense fallback={<SectionLoader />}>
                <CommunityHub session={session} onRequireAuth={() => setAuthOpen(true)} />
              </Suspense>
            </div>
          } />


          {/* Edu AI Page */}
          <Route path="/ai" element={
            <div className="py-10">
              <Suspense fallback={<SectionLoader />}>
                <AiGuidanceHub session={session} onRequireAuth={() => setAuthOpen(true)} guidanceContext={{ stage: profile.level.toUpperCase() as "SSC" | "HSC" | "DIPLOMA" | "UNDERGRADUATE" | "GRADUATE", districtCode: profile.districtCode || undefined, interests: profile.level === "HSC" ? [profile.targetPathway] : [] }} />
              </Suspense>
            </div>
          } />

        </Routes>
      </main>

      <nav className="mobile-bottom-nav fixed inset-x-3 z-40 grid grid-cols-5 rounded-2xl border border-slate-200 bg-white/95 px-2 py-2 shadow-2xl backdrop-blur lg:hidden">
        <Link to="/" className={`grid place-items-center gap-1 rounded-xl py-1.5 text-[10px] font-bold ${location.pathname === '/' ? "bg-[#071b2e] text-white" : "text-slate-500"}`}><Home size={19} /><span>{text("Home", "হোম")}</span></Link>
        <Link to="/institutions" className={`grid place-items-center gap-1 rounded-xl py-1.5 text-[10px] font-bold ${onInstitutions ? "bg-[#071b2e] text-white" : "text-slate-500"}`}><Compass size={19} /><span>{text("Explore", "অনুসন্ধান")}</span></Link>
        <Link to="/eligibility" className={`grid place-items-center gap-1 rounded-xl py-1.5 text-[10px] font-bold ${location.pathname === '/eligibility' ? "bg-[#071b2e] text-white" : "text-slate-500"}`}><Target size={19} /><span>{text("Match", "ম্যাচ")}</span></Link>
        <Link to="/institutions#deadlines" className={`grid place-items-center gap-1 rounded-xl py-1.5 text-[10px] font-bold ${onPlan ? "bg-[#071b2e] text-white" : "text-slate-500"}`}><CalendarDays size={19} /><span>{text("Plan", "পরিকল্পনা")}</span></Link>
        <Link to="/community" className={`grid place-items-center gap-1 rounded-xl py-1.5 text-[10px] font-bold ${location.pathname === '/community' ? "bg-[#071b2e] text-white" : "text-slate-500"}`}><MessageCircle size={19} /><span>{text("Community", "কমিউনিটি")}</span></Link>
      </nav>

      <footer className="bg-[#041321] px-4 py-8 text-center text-xs text-slate-500">
        <p>{text("EduPath BD · Verified guidance for informed decisions", "EduPath BD · সঠিক সিদ্ধান্তের জন্য যাচাইকৃত গাইডেন্স")}</p>
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={() => setDeviceCheckOpen(true)} className="min-h-11 rounded-full border border-slate-700 px-4 py-2 font-bold text-slate-300 transition hover:border-emerald-300 hover:text-emerald-300">{text("Device check", "ডিভাইস যাচাই")}</button>
          {session && <button type="button" onClick={() => setAccountOpen(true)} className="min-h-11 rounded-full border border-slate-700 px-4 py-2 font-bold text-slate-300 transition hover:border-cyan-300 hover:text-cyan-300">{text("Account & privacy", "অ্যাকাউন্ট ও প্রাইভেসি")}</button>}
        </div>
      </footer>

      <Suspense fallback={null}>
        <AuthModal open={authOpen && !session} onClose={() => setAuthOpen(false)} onAuthenticated={handleAuthenticated} />
        <DeviceCheckModal open={deviceCheckOpen} onClose={() => setDeviceCheckOpen(false)} />
        <ReminderCenter open={reminderCenterOpen} onClose={() => setReminderCenterOpen(false)} />
        {session && <AccountCenter onVerified={handleAuthenticated} open={accountOpen} onClose={() => setAccountOpen(false)} session={session} profileSyncState={profileSyncState} onAccountDeleted={handleAccountDeleted} />}
        {session && (session.user.role === "ADMIN" || session.user.role === "MODERATOR") && <AdminDashboard session={session} open={adminOpen} onClose={() => setAdminOpen(false)} onContentChanged={() => setCatalogRevision((current) => current + 1)} />}
      </Suspense>
    </div>
  );
}

function SectionHeading({ eyebrow, title, text, dark = false }: { eyebrow: string; title: string; text: string; dark?: boolean }) {
  return <div className="max-w-2xl"><p className={`text-xs font-black uppercase tracking-[0.2em] ${dark ? "text-emerald-300" : "text-teal-700"}`}>{eyebrow}</p><h1 className={`mt-3 text-3xl font-black tracking-[-0.025em] sm:text-4xl ${dark ? "text-white" : "text-slate-950"}`}>{title}</h1><p className={`mt-4 text-sm leading-7 sm:text-base ${dark ? "text-slate-300" : "text-slate-600"}`}>{text}</p></div>;
}

function GradeField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <Field label={label}>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{placeholder}</option>
        {GRADE_OPTIONS.map((grade) => <option key={grade.value} value={grade.value}>{grade.label}</option>)}
      </select>
    </Field>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-2 block text-xs font-bold text-slate-600">{label}</span><div className="field-shell">{children}</div></label>;
}

export default App;
