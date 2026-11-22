# PrevHealth website: specification

Studio project `prevhealthstudio`: http://localhost:3200/p/prevhealthstudio/spec (sign in as `admin@studio.dev`).
Status on 2026-11-10: **Plan ready, not built.** Source: prevhealth.us, captured the same day. `plan.json` here is a copy of the Plan.

## The job of the site

PrevHealth is a tech-enabled primary care provider with clinics in Burke, Virginia and Folsom, Pennsylvania, and Pilot Point, Texas coming soon.

- **Audience:** adults and families near those clinics, looking for a regular primary care clinic, chronic condition support, insurance and appointment information, and hours and directions.
- **One action:** book an appointment at booking.prevhealth.us, or call a clinic.
- **Rule from the owner:** every piece of information stays. Nothing is removed.

## What is better than today

| Today | New site |
|---|---|
| Teal and white template | A completely new identity (below) |
| Phone numbers mostly at the bottom of the page | Clinic phone numbers always in the header strip |
| "Social" footer heading with links on only some pages | Social links on every page |
| Patient Journey is a plain list of seven words | A journey that unfolds on scroll |
| Article images mislabelled for screen readers | Accurate descriptions |
| Long legal pages as a wall of text | Same words, with a contents list and calm reading layout |

## The new look

"A walk along the corridor of your neighbourhood clinic": real nurses in arched doorways, the Burke and Folsom buildings in the windows, and an appointment card at the end of every page.

- **Colours:** porch-blue canvas `#dfe4f5`, warm surface `#fffaf5`, plum ink `#2b2142`, brick-rose accent `#c7443b`.
- **Type:** Newsreader headings, Albert Sans text.
- **Shape:** soft 24px rooms and pill buttons.
- **Idea:** each clinic is a leaf of the logo's sprig. Burke and Folsom are grown leaves, and Pilot Point is a dashed outline until it opens.
- **Motion:** smooth and editorial, with smooth scrolling, image reveals on 18 sections, staggered lists on 24, gentle reveals on 39, parallax on 8, headline text animation on 7, and a pinned scrolling story for the Patient Journey. Legal pages and patient notices do not move.

Contrast with ProWellCare: PrevHealth is warm, local and for patients, and ProWellCare is a business-to-business technology brand. ProWellCare has no new design yet, so make sure its Plan differs when it runs.

## Sitemap: 25 pages, every current address kept

Home, About, Burke, Folsom, Pilot Point, Services, Smart Technology, Patient Journey, FAQs, News & Updates, Contact Us, 7 articles, Privacy Policy, Notice of Privacy Practices, Terms and Conditions, CAIS Certification, Good Faith Estimate (English and Spanish), Notice of Nondiscrimination.

Header: About, Locations (three clinics), Services, Smart Technology, Patient Journey, FAQs, News & Updates, Careers, Contact Us, Book Appointment.

## Forms

Send a Message: name, email, optional phone, location, message. See `FACTS-TO-CONFIRM.md` for where it sends.

## How completeness was checked

The Plan was compared with the captured site, sentence by sentence (`_plan-comparison.json`).

- All 25 pages are present at their current addresses.
- All 47 key facts are present: phone numbers, emails, addresses, hours, CPT codes, testimonials and key links.
- 1,331 of 1,417 lines match word for word, including all of the Privacy Policy, Notice of Privacy Practices, Terms and Conditions, FAQs and every article.
- The other 86 lines were reviewed by hand. They are form labels, viewer controls and footer repeats counted by the check, table labels and notice lines the new layout splits differently, and a few short lead-in lines reworded with the same meaning.

## Technical notes for the next person

Studio's reader only finds pages linked from the home page and cuts long pages off. To keep everything:
- The complete legal text and the 10 deeper pages were added to `site-specs/prevhealthstudio/reference/reference.json`. The original is saved here as `studio-reference-original.json`.
- The header notes and logo order in the Plan were adjusted by hand. Backups are in `studio-backup/`.
- **Do not press "Explore again" or use "Try another look" without re-checking.** Explore replaces the source and undoes these additions. A new look may need the header notes re-checked.

## Known limits

- The site has not been built. Its appearance and animation are only described so far.
- Studio cannot host PDFs (see the facts list).

## What is in this folder

`plan.json`, `look.json`, `brief.json`, `FACTS-TO-CONFIRM.md`, `_plan-comparison.json`, `pages/`, `articles/`, `notices/`, `assets/` (69 images and 3 PDFs, with `images.json`), `screens/`.
