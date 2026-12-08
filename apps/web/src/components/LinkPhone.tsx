import { useEffect, useRef, useState } from "react";
import { linkWithPhoneNumber, RecaptchaVerifier, type ConfirmationResult } from "@firebase/auth";
import { createServerSession } from "../lib/api";
import { getFirebaseAuth } from "../lib/firebase";
import { useLocale } from "../lib/locale";
import type { AppSession } from "../types/auth";

export function LinkPhone({ session, onVerified }: { session: AppSession; onVerified: (value: AppSession) => void }) {
  const { text } = useLocale();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [confirmation, setConfirmation] = useState<ConfirmationResult>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const container = useRef<HTMLDivElement>(null);
  const verifier = useRef<RecaptchaVerifier | null>(null);
  const phoneTestMode = import.meta.env.VITE_FIREBASE_PHONE_TEST_MODE === "true";
  useEffect(() => () => {
    verifier.current?.clear();
    verifier.current = null;
  }, []);
  async function submit() {
    setBusy(true); setMessage("");
    try {
      const auth = getFirebaseAuth();
      const user = auth.currentUser;
      if (!user || !container.current) throw new Error(text("Sign in again.", "আবার সাইন ইন করুন।"));
      if (!user.phoneNumber && !confirmation) {
        if (!/^\+[1-9]\d{7,14}$/.test(phone.trim())) throw new Error(text("Enter a valid international phone number.", "সঠিক আন্তর্জাতিক ফোন নম্বর দিন।"));
        auth.settings.appVerificationDisabledForTesting = phoneTestMode;
        verifier.current?.clear();
        verifier.current = null;
        // Each attempt needs a fresh DOM node; reCAPTCHA remembers rendered elements.
        const target = document.createElement("div");
        container.current.replaceChildren(target);
        verifier.current = new RecaptchaVerifier(auth, target, { size: "invisible" });
        setConfirmation(await linkWithPhoneNumber(user, phone.trim(), verifier.current));
        setMessage(phoneTestMode ? text("Enter the configured test OTP. No SMS is sent.", "কনফিগার করা টেস্ট OTP দিন। SMS পাঠানো হয় না।") : text("Enter the OTP sent to your phone.", "ফোনে পাঠানো OTP দিন।"));
      } else {
        if (!user.phoneNumber) await confirmation!.confirm(code.trim());
        onVerified(await createServerSession(await user.getIdToken(true), session.user.username, session.user.displayName));
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : text("Verification failed", "যাচাই ব্যর্থ হয়েছে"));
    } finally {
      verifier.current?.clear();
      verifier.current = null;
      container.current?.replaceChildren();
      setBusy(false);
    }
  }
  return <section className="mt-4 rounded-xl border p-4">
    <label className="admin-field"><span>{confirmation ? text("SMS verification code", "এসএমএস কোড") : text("Verify phone on this account", "এই অ্যাকাউন্টে ফোন যাচাই করুন")}</span>
      {confirmation ? <input value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} onChange={e => setCode(e.target.value)} /> :
        <input value={phone} type="tel" autoComplete="tel" placeholder="+880…" onChange={e => setPhone(e.target.value)} />}
    </label>
    {phoneTestMode && !confirmation && <p className="mt-2 text-xs text-slate-600">{text("Academic test mode: use only a fictional number configured in Firebase.", "একাডেমিক টেস্ট মোড: শুধু Firebase-এ কনফিগার করা কাল্পনিক নম্বর দিন।")}</p>}
    <div ref={container} />
    <button disabled={busy} onClick={submit} className="mt-2 min-h-11 text-sm font-bold text-teal-700">{confirmation ? text("Verify code", "কোড যাচাই") : text("Verify phone", "ফোন যাচাই")}</button>
    {confirmation && <button disabled={busy} className="ml-3" onClick={() => { setConfirmation(undefined); setCode(""); }}>{text("Change number", "নম্বর বদলান")}</button>}
    {message && <p role="alert">{message}</p>}
  </section>;
}
