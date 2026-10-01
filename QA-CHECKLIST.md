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

## Catalog v2 · phase 2 — the new store catalog (2026-10-01)

Check each item on your phone first, then on a computer.

- [ ] **Catalog opens like a store** (/catalog).
  - The dark "מבצעים חמים" band sits at the top. Below it is one row per category, in your category order.
  - Each row swipes sideways and ends with a "כל …" tile.
  - The page never scrolls sideways as a whole.
- [ ] **Chips and quick filters.**
  - Tap a category chip: its page opens, and the chip is highlighted and fully visible.
  - Tap "במבצע" or "★ בחירת המשתלה". They combine, and "ניקוי הסינון" resets them.
- [ ] **Search.** Search "זית" and "אלון": the matching items show in a grid. A nonsense word shows "לא מצאנו התאמה" with a way out.
- [ ] **Add from a card.** Tap "+" on a card.
  - The list icon in the header shows the count.
  - A green "נוסף לרשימה" note appears near the bottom.
  - The card's "+" turns into "✓".
- [ ] **Item page** (open any tree). Change the quantity, then tap "+ הוספה לרשימה" in the bottom bar.
  - The button turns green "✓ נוסף · לרשימה", and the note appears above the bar.
  - The WhatsApp button opens a message that names the tree.
- [ ] **The request list.** Open it from the header icon or the bottom bar.
  - Change a quantity, remove an item, and close it with ✕ or by tapping outside.
- [ ] **Send a request** with your own phone number.
  - The list empties and "הבקשה נשלחה ✓" shows.
  - Your Telegram alert lists the items under "פריטים מהקטלוג (מאומת)", with sizes and prices from the site (not anything typed).
- [ ] **An old list survives.** A list built before this update still opens, with the same trees.
- [ ] **Old links.** /sales opens the catalog filtered to sales. An old-site link such as /olive-trees opens the olive category.
- [ ] **Prices off.** In admin settings, turn off "הצגת מחירים". The catalog, item pages and the list show no prices. The sale badges stay. Then turn it back on.
- [ ] **Old leads read well.** Admin → leads: leads from before the update still show their trees.

## Catalog v2 · phase 3 — homepage "מבצעים חמים", "דיירים ותיקים" retired (2026-10-01)

- [ ] **Homepage deals** (phone, then computer). Below the seasons strip, "מבצעים חמים" shows:
  - A dark story card for a starred tree, with its age and a "בואו לראות אותו בשורות" button.
  - The other deals, each with its price, "במקום" the old price, "חוסכים ₪…" and the end date when one is set.
  - The row swipes sideways on the phone.
- [ ] **"לכל המבצעים בקטלוג"** opens the catalog filtered to sales.
- [ ] **Nav "מבצעים"** (desktop bar and phone menu) scrolls to the homepage section. The phone menu closes.
- [ ] **No deals → no section.** Remove every promo and star in admin. The section and the nav link disappear, and the catalog link stays. Then put them back.
- [ ] **"דיירים ותיקים" is gone everywhere.** No chip, shelf, badge or filter.
  - The ancient olive appears under "עצי זית", with its tag number, age and height.
  - Ask the site's chat about it: the reply never uses the term.
- [ ] **Old link.** The old site's `/olive-tree` opens the olive-trees category.

## Catalog v2 · phase 4 — the new admin catalog (2026-10-01)

Do these on your phone first, then on a computer. Use a test item, or change something and change it back.

- [ ] **Admin menu.** /admin shows six areas: ראשי · קטלוג · פניות · תוכן ומדיה · עוזר ומזכיר · הגדרות.
  - On the phone they open from the ☰ button.
  - "תוכן ומדיה" and "עוזר ומזכיר" lead to their pages.
  - The site's own header, footer and chat no longer appear inside admin.
- [ ] **Catalog list** (ניהול → קטלוג).
  - Tap ☆ on an item: it turns ★ and appears in "מבצעים חמים" on the site. Tap again to undo.
  - Tap "במלאי": it becomes "אזל" and the site shows "אזל". Tap again to undo.
- [ ] **"דורש תשומת לב"** lists items missing a photo or a price, promos ending within 3 days, and items whose category has no intro.
- [ ] **Edit an item.** Open one, change the description, add a size with a price, and save.
  - The toast says "הפריט נשמר".
  - The site shows the new size on the item page.
- [ ] **Promo in the editor.** Turn on "מבצע", type 15 and pick an end date.
  - The preview shows each size's new price.
  - Save, and the site shows the sale until that date.
- [ ] **Photos from the phone.** In the editor, tap "+ תמונה" and take a photo. Move it to be the main one (→), save, and check the catalog card.
- [ ] **Two places at once.** Open the same item on the phone and on the computer. Save on one, then save on the other.
  - The second save says "השתנה בינתיים — טענו את הדף מחדש".
  - Nothing you typed disappears from the screen.
- [ ] **New item.** "+ פריט חדש", fill name, category and a price, then save. It appears on the site.
  - Try a product too: first add a "מוצרים" category in the categories tab.
- [ ] **Categories tab.** Write an intro for each category (it appears at the top of the category page). Move a category with ▲▼: the catalog shelves follow.
- [ ] **Promos tab.** Change a promo's percent or end date, remove one, and add a new one from the list.
- [ ] **Delete.** Deleting an item or an empty category asks "למחוק סופית?" first.

## Catalog v2 · phase 5 — the bot and the site chat on the new catalog (2026-10-01)

**Telegram** (each change comes as a preview with ✅ / ✖ — try ✖ too):

- [ ] Ask "מה במבצע עכשיו?". You get the running promos and the ★ items.
- [ ] "תוריד את האלון ל־3,500". The preview shows the old and new price of that size; ✅ updates the site.
- [ ] "מבצע 15% על הכליל עד סוף החודש". The preview lists each size's new price ("₪… במקום ₪…") and the end date; ✅ updates the site.
- [ ] "תסמן את הזית בכוכב". After ✅ it appears in "מבצעים חמים".
- [ ] Ask about a name that fits two items (for example "אלון"). The bot asks which one instead of guessing.
- [ ] Send a photo and say "זו תמונה חדשה לכליל". The approval arrives with the photo itself.
- [ ] "תוסיף מוצר: ערכת טפטוף בקטגוריית השקיה, קטנה 180, גדולה 290". The preview shows every field.
  - This needs a "מוצרים" category from phase 4.
- [ ] **Stale approval:** ask for a change but don't approve. Edit the same item in admin, then tap ✅. The bot says "השתנה בינתיים — בקש שוב", and nothing changes.

**Site chat** (send from your own browser):

- [ ] Ask about olive trees. The answer names real items with their real prices or "החל מ־", and any running promo.
- [ ] Ask for something that isn't in the catalog. It says so and suggests something that is, without inventing.
- [ ] Ask the chat to "make a discount". It can't change anything.

## Catalog v2 · phase 6 — internal cleanup (2026-10-01)

Nothing new to see; this is a quick check that nothing broke.

- [ ] Homepage, catalog, a tree page and a product page open normally.
- [ ] Admin → קטלוג: edit and save an item.
- [ ] The weekly Telegram summary names the most-viewed pages by their item names, products included.
  - To get it now: Admin → עוזר ומזכיר → המזכיר בטלגרם, set the weekly summary day to today and the hour to the current hour, save, keep `npm run dev:all` running, and wait a minute.

## Leads list, cart icon, demo catalog (2026-10-02)

- [ ] **Cart icon** in the header (phone and computer): it shows the number of items in the list and opens it.
- [ ] **Shelf arrows** (computer): "next" on the left points left; "back" on the right points right.
- [ ] **Demo catalog:** the catalog shows ~10 items per category plus השקיה / מצעים ודשנים / אביזרי שתילה.
  - To remove all demo items: `npx tsx scripts/demo-catalog.ts remove` (in `site/`).
- [ ] **Leads (ניהול → פניות):**
  - One compact row per lead; tap a row for the details, the dial link, quotes sent and delete.
  - Change a status from the row's selector; a toast confirms.
  - Mark a lead "לא רלוונטי": it moves to the "ארכיון" tab. Change it back and it returns.
  - With more than 30 leads in a tab, "הבאות ←" shows the next page.
- [ ] **Retention:** archived leads lose name, phone, email and text 24 months after they were closed (runs nightly after the backup). Nothing to test now — just know it's on.
