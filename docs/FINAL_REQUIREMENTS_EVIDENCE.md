# Final requirements evidence

Run these commands before the presentation:

```bash
npm run typecheck
npm test
npm run verify:api
npm run verify:release
npm run build
npm run cap:sync -w @edupath/web
npm run android:doctor
```

The authoritative 24-item mapping is in `docs/REQUIREMENTS_TRACEABILITY.md`. Presentation evidence is grouped below.

| Evidence group | Requirements demonstrated | Where to show it |
|---|---|---|
| Data design | Scalable PDF ERD | `output/pdf/EduPath-BD-ERD.pdf` |
| Identity/security | Live username, verified email, JWT/session and roles | Authentication modal and protected admin request |
| Admission workflow | Inputs/dropdowns, pagination, React Datepicker, database eligibility, comparison, application plan and document checklist | Student dashboard |
| Social proof | Real-time comments/replies, like/dislike and rating | Community section in two tabs/devices |
| Rich content | External video/audio, cloud media, Leaflet map and nearest-campus location | Media and campus section |
| Intelligence | Trained on-device TensorFlow.js prediction plus source-aware generative AI | Eligibility result and Edu AI result mode/citations |
| APIs/frontend | REST, GraphQL, React, Tailwind, Framer Motion, Vite and Capacitor | Source tree and live app |
| Delivery | Git, Docker, CI/CD, offline PWA, accessibility and localization | Commit history, workflow and offline/language demo |
| Reporting | Protected dataset/CSV/XML, XSD, native Crystal report, Windows preview and PostgreSQL views | Admin analytics and `reports/crystal/EduPathAnalytics.rpt` / `EduPathAnalytics-preview.png` |

## Honest external completion points

- Live Gemini generation needs a free Gemini API key; the key-free mode is a deterministic, source-aware fallback and is labelled as such.
- Firebase email uses the free tier; the no-cost phone demo uses Firebase fictional numbers. Real phone SMS requires Blaze billing.
- Live Supabase Storage and PostgreSQL use free-tier project credentials; demo adapters need none.
- The native Crystal report was authored and previewed on Windows on 7 December 2026. Its `.rpt`, XML dataset and preview are committed in `reports/crystal/`. Local static checks passed for all four assets and 16 metric records. Reopening in the Windows designer and compiling/running the optional viewer have not been independently reverified.
- Android source and native project are ready; final physical-device acceptance and signed bundle require the student's phone/Android Studio. iOS compilation requires a Mac even though the application code is shared.

## 8 December 2026 verification checkpoint

- Local `npm run qa` passed (29 API tests, 31 operations tests, model/API/release/production/security-scope checks and both builds).
- [GitHub CI run 47797386647](https://github.com/md-ridoy21/EduPathBD/actions/runs/47797386647) on baseline `5168fcb` passed the release gate, two-browser PostgreSQL community test, Docker readiness and Android debug APK compilation. This is evidence for that revision, not a claim that later commits have completed CI.
- Native report commit `ffde301` was synchronized with the feature branch. Report figures are a dated snapshot, not a live dashboard. Do not publish additional private reporting data.
- Local PostgreSQL, Firebase Admin and Supabase bucket connectivity passed. The earlier nested npm invocation dropped `--exercise-providers`; it did not exercise linked identity, cloud upload/readback or Gemini generation.
- To exercise the three live providers with configured production credentials, run:

```bash
NODE_ENV=production DEMO_MODE=false npm run verify:integrations --workspace @edupath/api -- --exercise-providers
```

This reads a linked verified account, uploads/reads/removes only a temporary probe image and makes a Gemini request. A fictional Firebase number is valid test-mode evidence, not proof of real SMS delivery. Capture fresh results before claiming live provider completion. Keep the existing APK; physical-device testing and optional Windows viewer runtime remain separate checks. Requirement 24 is not separately specified in the supplied teacher sheet.

## Final application checkpoint — 8 December 2026

- Application source revision: `18f18c317eb6a0bf7a0960ca35188dc5a4acaef3`. [CI run 47986476759](https://github.com/md-ridoy21/EduPathBD/actions/runs/47986476759) passed all three jobs: release gate (including browser E2E and security checks), PostgreSQL two-browser community regression, Docker readiness and Android debug APK compilation/artifact upload.
- Earlier local QA at `8b837b5` passed 29 API and 31 operations tests and builds. The corrected provider command passed 6/6 live checks at that checkpoint: PostgreSQL, Firebase Admin, linked verified email/phone identity, Supabase upload/sign/read/delete, storage bucket and Gemini generation. These are dated results, not new local runs on the final source.
- Student registration, email verification, STUDENT role and eligibility UI were demonstrated on the student's laptop. After commit `18f18c3`, the student's screenshot shows Cloud profile: Synced. Local and remote source hashes matched at that check (0 ahead / 0 behind).
- `e9ed958` fixes reCAPTCHA element reuse in phone linking and phone sign-in. `18f18c3` aligns the student profile payload (interest, GPA, location, subject results) with server validation and adds sign-out accessible naming and a semantic eligibility heading.
- Still to verify on the final source: fresh OTP after the fix (fictional-number mode is not real SMS), profile persistence across devices and sign-in, fresh in-app quality audit, local APK rebuild/install and physical-device acceptance. The CI APK targets an emulator configuration; use the correct local LAN or HTTPS API URL for the presentation phone.
- The remaining unspecified course requirement #24, native Windows report reopen/viewer runtime and signed iOS distribution are not claimed as completed. No schema change or database reset was needed for these frontend fixes.
