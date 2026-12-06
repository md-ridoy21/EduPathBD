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
  useEffect(() => () => verifier.current?.clear(), []);
  async function submit() {
    setBusy(true); setMessage("");
    try {
      const auth = getFirebaseAuth();
      const user = auth.currentUser;
      if (!user || !container.current) throw new Error(text("Sign in again.", "আবার সাইন ইন করুন।"));
      if (!user.phoneNumber && !confirmation) {
        verifier.current?.clear();
        verifier.current = new RecaptchaVerifier(auth, container.current, { size: "invisible" });
        setConfirmation(await linkWithPhoneNumber(user, phone.trim(), verifier.current));
      } else {
        if (!user.phoneNumber) await confirmation!.confirm(code.trim());
        onVerified(await createServerSession(await user.getIdToken(true), session.user.username, session.user.displayName));
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : text("Verification failed", "যাচাই ব্যর্থ হয়েছে"));
    } finally { setBusy(false); }
  }
  return <section className="mt-4 rounded-xl border p-4">
    <label className="admin-field"><span>{confirmation ? text("SMS verification code", "এসএমএস কোড") : text("Verify phone on this account", "এই অ্যাকাউন্টে ফোন যাচাই করুন")}</span>
      {confirmation ? <input value={code} inputMode="numeric" autoComplete="one-time-code" maxLength={6} onChange={e => setCode(e.target.value)} /> :
        <input value={phone} type="tel" autoComplete="tel" placeholder="+880…" onChange={e => setPhone(e.target.value)} />}
    </label>
    <div ref={container} />
    <button disabled={busy} onClick={submit} className="mt-2 min-h-11 text-sm font-bold text-teal-700">{confirmation ? text("Verify code", "কোড যাচাই") : text("Verify phone", "ফোন যাচাই")}</button>
    {confirmation && <button disabled={busy} className="ml-3" onClick={() => { setConfirmation(undefined); setCode(""); }}>{text("Change number", "নম্বর বদলান")}</button>}
    {message && <p role="alert">{message}</p>}
  </section>;
}
