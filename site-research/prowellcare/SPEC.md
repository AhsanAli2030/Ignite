# ProWellCare website: specification

Source of truth for the content: `brief.json` in this folder, which is the Studio Brief for project `prowellcare`
(http://localhost:3200/p/prowellcare/brief). Everything factual was read on prowellcare.com on 2026-11-10.
Claims that need a decision are in `FACTS-TO-CONFIRM.md` and are held back from the Brief until confirmed.

## The job of the site

ProactiveWellness Care (ProWellCare) runs remote patient monitoring (RPM) and chronic care management (CCM) for
physician practices: connected devices, licensed nurses, and the CHARMS monitoring software.

- **Primary audience:** decision makers at private practices, value-based groups and ACOs, hospitals and health
  systems, and FQHCs.
- **Second audience:** enrolled patients and the adult children who care for them, on their own calm page.
- **One action:** request a demo or a 10-minute call.
- **Order of argument:** staff workload first (we run the whole program), clinical trust second, reimbursement third.

## What is better than today

| Today | New site |
|---|---|
| A pop-up forces everyone to pick provider or patient before seeing anything | No gate; a For Patients link in the header |
| Desktop menu only appears on very wide screens; 1440px laptops get the mobile menu | Normal navigation at normal widths |
| Specialty list repeated twice on one page | One list |
| CCM billing sections are headings with no text | Real content from the site's own FAQs and articles |
| Twelve research figures called "real-world results" | Labelled as published research, with a source on every figure |
| Eight pages share the same page title, "ProactiveWellness Care" | Unique title and description per page |
| Conflicting revenue figures | One set, once chosen (see facts list) |
| Template look, navy and coral, little motion | Fresh premium identity with rich, purposeful animation |

Current addresses are kept for every page that carries over, so links and search rankings survive.

## Sitemap (25 pages)

| Page | Address | Job |
|---|---|---|
| Home | `/` | Say what we do in ten seconds and move to a demo |
| Remote Patient Monitoring | `/rpm` | Outcomes, revenue and no added payroll |
| Chronic Care Management | `/ccm` | Turnkey, as an extension of the practice |
| CHARMS Software | `/software` | The product, fully managed or self-directed |
| Devices | `/devices` | Five devices, no capital investment |
| Who We Serve | `/programs/types` | Four organization types |
| By Specialty | `/programs/speciality` | What each specialty monitors |
| By Condition | `/programs/conditions` | Conditions and what a program includes |
| Why Partner With Us | `/why-partner-with-us` | Six reasons and the research |
| Meet the Team | `/meet-the-team` | Four leaders with full bios |
| For Patients | `/patients` | Plain, warm reassurance; phone always in view |
| FAQs | `/faqs` | All 25 questions, grouped |
| News & Updates | `/news` | Eight featured articles |
| Eight articles | `/news/<slug>` | Medicare 2026 rule, heat waves, Phoenix Pharmacy, white coat, stress gap, integrating CCM and RPM, FQHC codes, dementia |
| Contact | `/contact` | Demo form, message form, details and map |
| Glucose Tutorial | `/bg-tutorial` | Video poster that opens YouTube |
| Privacy, Terms | `/privacy`, `/terms` | Approved legal text only |

## Forms

Both send to info@prowellcare.com. Neither should collect medical details.

- **Request a demo:** first name, last name, phone, email (all required), clinic name and organization type (optional).
- **Send a message:** first name, last name, email, message (required), phone (optional).

## Voice

Clinically credible, calm and plain-spoken with practice leaders. Warm, simple and reassuring with patients.
No hype, no guarantees, no medical advice, no claim that is not in the Brief.

## Look and motion

- A completely fresh, premium, original look. No brand colours or fonts specified; the current navy, coral and Proxima are not carried over.
- Must sit well with the existing logo; a white version is provided for dark backgrounds.
- Must not look like the current site, a generic stock-photo medical site, or hospital-blue clichés.
- **Motion level: bold.** Scroll story of one reading from home device to nurse to doctor, figures that count up, devices that move into place, a CHARMS screen that assembles itself, moving partner logos, page transitions.
- Reduced-motion settings respected. Patients and legal pages stay calm, because many readers are older.

## Images

37 images are uploaded to the Studio project: 2 logos, 4 team portraits, 7 device shots, 10 people and product images, 6 EHR partner logos, 7 article images, 1 video poster.
Everything captured is in `assets/`, listed in `assets/images.json`. Certification badges are held back, and images with garbled AI text are left out.

## Known limits for the Plan and Build stage

- Studio's writers cannot embed video, so the tutorial links out to YouTube.
- The Brief has no field for long text, so each featured article is carried as a condensed outline. The full text is in `articles/`.
- The Privacy and Terms text must be supplied before launch. Their pages must never be written or rewritten by Studio.
- Studio sites have no sign-in, so the Portal remains a link to the existing app.
- 36 archived articles are not on the new site, so their addresses need redirects when it replaces the old one.

## What is in this folder

- `brief.json`: the Studio Brief as it stands for your review (not yet approved)
- `brief-detail.json`: the content merged into it
- `FACTS-TO-CONFIRM.md`: decisions needed
- `pages/`: 17 captured pages (text, FAQ answers, links, forms) plus the menus and demo form
- `articles/`: all 44 articles
- `assets/`: all 101 images, with `images.json`
- `screens/`: desktop and phone screenshots of the current site
