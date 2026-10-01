# QA checklist — owner hands-on tests

Things that can't be fully verified automatically. Each item says where, what to do, and what you should see. Tick when it passes; write a note when it doesn't.

Run the app with `npm run dev:all` in `site/`. On a phone on the same Wi-Fi, use the "Network:" address it prints.

## Track A — urgent fixes (2026-10-01)

### Telegram bot
- [ ] **Approval buttons.** Send the bot "תעלה את מחיר הרימון ל־2,500".
  - Expect: a short reply, then a separate "🟡 לאישורך" message with ✅ אשר / ✖ ביטול.
  - Tap ✖: "בוטל", and the price is unchanged on the site.
  - Repeat and tap ✅: "✅ עודכן…", and the new price shows on /catalog within seconds. Then ask the bot to set it back to 2,400.
- [ ] **Single use.** Tap ✅ on an old approval message a second time. Expect "הבקשה כבר טופלה או שאינה קיימת".
- [ ] **Photo from the field.** Send a photo with the caption "תמונה חדשה לאלון".
  - Expect: an approval message. After ✅ the photo shows on the oak's page, and its address starts with /media/.
- [ ] **New tree preview is complete.** Ask the bot to add a new tree, giving it a story and care notes.
  - Expect: the "🟡 לאישורך" message shows the full story and the AI-notes line ("גלוי ללקוחות דרך הצ'אט"), not a cut-off version.
- [ ] **Quote by email** (only if Resend is set up). Ask for a quote for a lead that has an email.
  - Expect: the full email in a "🟡 לאישורך" message. Nothing is sent before ✅.

### Admin
- [ ] **Login.** Log in again: username `nadav`, password, then the Telegram code. The new session secret signed you out.
- [ ] **Code resend limit.** On the code screen, tap "send a new code" twice within a minute. Expect the message "קוד נשלח ממש עכשיו…" the second time.
- [ ] **Big photo upload.** In admin → catalog, upload a phone photo of 2–5 MB to a tree. Expect it to save and show on the tree page.

### Public site (phone, 375px)
- [ ] **Menu opens** on your phone, using the Network address.
- [ ] **Tree-page quote.** On a tree page, tap "בקשו הצעת מחיר לעץ הזה".
  - Expect: the form shows "הבקשה לגבי: <tree name>" with "הצעת מחיר" preselected.
  - Submit a test, and the lead in admin / Telegram names the tree.
- [ ] **Quantity field** (/catalog, open a category).
  - Clear the field and type 5: it shows 5, not 15.
  - −/+ buttons are easy to hit.
  - Typing 2000 caps at 999.
- [ ] **Catalog headers** read "זן אחד" / "עץ אחד" where there is a single item.

## Catalog v2 · phase 1 — database moved to SQLite (2026-10-01)

- [ ] **Your data is all there.**
  - Admin → leads: every lead you had, with its items.
  - Catalog: the same 6 trees, prices and promos as before.
- [ ] **Admin edits still save.** Change a tree's price in admin → the new price shows on /catalog. Then change it back.
- [ ] **Bot edits still save.** Ask the bot to change a price → ✅ → the site shows it. Then ask it to change the price back.
- [ ] **Reminders.**
  - On a lead alert, tap "⏰ בעוד 3 שעות".
  - Ask the bot "תזכיר לי מחר בבוקר לחזור לדנה".
  - Then ask "אילו תזכורות פתוחות יש לי?" — both reminders appear.
- [ ] **Backup.** After the next morning, `site/.data/backups/` contains a new `nursery-<date>.db`.
- [ ] **Bot promo shows the real price.** Ask the bot "מבצע על הכליל במחיר 3,500".
  - Expect: the preview shows the price the site will display (rounded to ₪10) and the percent.
  - Ask for something like "מבצע על הכליל ב־500 ש״ח" (87% off). Expect a refusal ("מבצע אפשרי בין 1% ל־70%"), with no approval buttons.
- [ ] **No "hidden price" option.** In admin → catalog, a tree's form no longer offers "מוסתר — למחיר צרו קשר". The price stays as typed.
