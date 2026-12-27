'use strict';

const contact = require('./contact.cjs');

const PORTRAIT = Object.freeze({
  src: '/assets/frame/cyrus-black-sweater.webp',
  width: 768,
  height: 1365,
  alt: 'Cyrus Alcala in a dark knit sweater against a warm light wall, framed with headroom above his hair.'
});

const WRITING_SAMPLE = Object.freeze({
  eyebrow: '01 / WRITING SAMPLE',
  clarification: 'Illustrative writing sample based on this site’s own portrait — not a client testimonial.',
  questionBeforeItalic: 'Why does my photo look',
  questionItalic: 'cropped on the website?',
  views: [
    {
      id: 'reply',
      label: 'Customer reply',
      heading: 'Customer reply',
      paragraphs: [
        'Your original photo is intact. The page hides the top to fit a shorter frame. You don’t need to upload a new photo. I’ll adjust the framing and check it on mobile and desktop.'
      ]
    },
    {
      id: 'article',
      label: 'Help article',
      heading: 'Keep the top of a portrait in view',
      steps: [
        'Open the original photo. If you can see all your hair, you can keep the file.',
        'In the page editor, select the portrait and look for the crop or focal point. If you can adjust it, move the focus closer to the top.',
        'Preview the page on a phone and a wider screen. Leave a little space above your head. If the editor has no crop control, send both views to the person who maintains the site.'
      ]
    },
    {
      id: 'fix',
      label: 'Website fix',
      heading: 'Website fix',
      paragraphs: [
        'The portrait is tall, but the page uses a shorter frame. Set the portrait to 4:5 and anchor it near the top. Check the same component on Home and About. Keep the change separate from the video thumbnails.'
      ]
    }
  ]
});

const WEB_PROJECTS = [
  {
    id: 'ai-freebies-river',
    kind: 'WEBSITE / CURATED DIRECTORY',
    title: 'AI Freebies River',
    summary: 'A directory of genuinely free AI tools, guides and learning resources organized by what a visitor wants to do — learn, create, build, earn or connect. Each listing records pricing terms, limits, licence notes and verification dates so people can judge what is actually free before signing up.',
    contribution: 'Information architecture, review criteria, entry documentation and static site implementation.',
    primaryHref: '/freebies/',
    primaryLabel: 'Open AI Freebies River',
    secondaryHref: '/work/ai-freebies-river/',
    secondaryLabel: 'Read case study',
    routeNote: 'Served on /freebies/ and /work/ai-freebies-river/ via the separate AI Freebies River Worker in production.'
  },
  {
    id: 'techwriter-bot',
    kind: 'DOCUMENTATION TOOL',
    title: 'Technical Writer Bot',
    summary: 'A documentation workspace for source-based research, draft review and technical diagrams. Writers bring source notes or open a sample session, ask questions with traceable references and check clarity before exporting.',
    contribution: 'Workflow design, prompt structure, source-reference UX and Cloudflare Pages / Svelte implementation.',
    primaryHref: 'https://tw-bot.pages.dev/',
    primaryLabel: 'Open Technical Writer Bot',
    secondaryHref: '/work/techwriter-bot/',
    secondaryLabel: 'Read case study',
    repoHref: 'https://github.com/cyalcala/techwriter-bot',
    screenshot: '/assets/projects/techwriter.webp',
    screenshotAlt: 'Technical Writer Bot interface showing document context and writing review controls',
    sampleExample: {
      question: 'Review this onboarding step for clarity before release.',
      answer: 'Split the single paragraph into three numbered actions, name the exact menu item and move the permission check to step 1.',
      source: 'Checked live at tw-bot.pages.dev (public open-session workspace with built-in sample data; no account required).'
    }
  },
  {
    id: 'va-freelance-hub',
    kind: 'WEBSITE / DIRECTORY',
    title: 'VA Freelance Hub',
    summary: 'A remote-work directory structured for Filipino virtual assistants and freelancers, separating verified job boards and company listings from clutter so applicants can compare openings quickly.',
    contribution: 'Directory structure, plain-language category writing and static web build.',
    primaryHref: '/work/va-freelance-hub/',
    primaryLabel: 'Read case study',
    secondaryHref: 'https://remotejobs-ph.pages.dev',
    secondaryLabel: 'Open live site',
    repoHref: 'https://github.com/cyalcala/va-freelance-hub',
    screenshot: '/assets/projects/va-hub.webp',
    screenshotAlt: 'VA Freelance Hub listing directory interface'
  },
  {
    id: 'hvac-ad-crew',
    kind: 'WEBSITE',
    title: 'HVAC Ad Crew',
    summary: 'A service landing site written and built to explain a narrow offer plainly, pairing clear scope copy with short sample previews.',
    contribution: 'Copy structure, page layout and static frontend build.',
    primaryHref: '/work/hvac-ad-crew/',
    primaryLabel: 'Read case study',
    secondaryHref: 'https://hvacadcrew.com',
    secondaryLabel: 'Open live site',
    repoHref: 'https://github.com/cyalcala/ad-agency-cyrus',
    screenshot: '/assets/projects/hvac-ad-crew.webp',
    screenshotAlt: 'HVAC Ad Crew website overview'
  }
];

const VIDEO_STUDIES = [
  {
    slug: 'skincare-study',
    path: '/work/skincare-study/',
    title: 'Amber serum',
    label: 'Skincare study · Independent concept',
    duration: '0:15',
    aspect: '9:16 vertical (720 × 1280)',
    poster: '/assets/frame/serum-packshot.webp',
    posterWidth: 720,
    posterHeight: 1280,
    posterAlt: 'Amber glass serum bottle with dropper against a warm olive backdrop',
    video: '/assets/frame/skincare-study.mp4',
    summary: 'A 15-second vertical skincare concept edited around three clear beats: a moving highlight across the bottle, a macro dropper shot and a clean closing packshot.',
    contribution: 'Shot planning, cut timing, pacing and finishing edits using Higgsfield-assisted motion clips. Independent personal study (no brand affiliation).',
    goal: 'Keep the bottle silhouette and dropper readable from the first frame in a vertical phone layout.',
    approach: 'Opened with a travelling highlight across the glass, cut to a single-drop close-up for pacing, then held on the full packshot so the silhouette stays legible without sound.',
    audioNote: 'Includes a music/ambient audio track with no spoken dialogue; the visual sequence works silently.'
  },
  {
    slug: 'coffee-study',
    path: '/work/coffee-study/',
    title: 'Iced espresso',
    label: 'Coffee study · Independent concept',
    duration: '0:15',
    aspect: '9:16 vertical (720 × 1280)',
    poster: '/assets/frame/coffee-study.webp',
    posterWidth: 540,
    posterHeight: 960,
    posterAlt: 'Glass of iced espresso with condensation and warm amber lighting',
    video: '/assets/frame/coffee-study.mp4',
    summary: 'A 15-second vertical beverage concept moving from espresso extraction to settling ice and a close-up of the finished glass.',
    contribution: 'Sequence planning, cut selection, rhythm and finishing edits using Higgsfield-assisted motion clips. Independent personal study (no brand affiliation).',
    goal: 'Show temperature and texture clearly in a short vertical clip without relying on voiceover.',
    approach: 'Paced short cuts from the pour through settling ice into the finished condensation close-up.',
    audioNote: 'Includes ambient/sound design audio with no spoken dialogue; understandable with sound muted.'
  },
  {
    slug: 'still-to-story',
    path: '/work/still-to-story/',
    title: 'From still to story',
    label: 'Photo-to-video study · Independent concept',
    duration: '0:15',
    aspect: '9:16 vertical (720 × 1280)',
    poster: '/assets/frame/from-still-to-story.webp',
    posterWidth: 540,
    posterHeight: 960,
    posterAlt: 'Warm brushed-brass table lamp glowing against a terracotta wall',
    sourceStillPreview: '/assets/frame/still-source-preview.webp',
    sourceStillFull: '/assets/frame/still-source.png',
    sourceStillAlt: 'Original unlit brushed-brass table lamp reference photograph before motion and warm light edit',
    video: '/assets/frame/from-still-to-story.mp4',
    summary: 'A 15-second vertical homeware concept built from one supplied lamp photograph, using a controlled camera move and warm light reveal while keeping the lamp recognizable.',
    contribution: 'Reference setup, Higgsfield image-to-video motion exploration, pacing and side-by-side comparison edits. Independent personal study (no brand affiliation).',
    goal: 'Test how far a single still photograph can go into short motion without distorting the object.',
    approach: 'Anchored the opening frame to the original lamp photograph, timed the warm light reveal and preserved the silhouette through the final cut.',
    audioNote: 'Includes an ambient audio track with no spoken dialogue; visual comparison works without sound.'
  }
];

const EXPERIENCE_HIGHLIGHTS = [
  {
    area: 'Technical writing',
    summary: 'At Insight Direct, I worked with subject experts to turn procedures into searchable articles and technical guides.'
  },
  {
    area: 'Customer service',
    summary: 'At IntouchCX and SYKES, I helped customers resolve issues, documented cases and shared escalation details.'
  }
];

const CAREER_TIMELINE = [
  {
    dates: 'Sep 2025 — Present',
    role: 'Claims Manager — Natural Hazards',
    org: 'WNS Global Services · Manila, Philippines',
    details: 'Adjudicate complex claims records against policy guidelines, run cross-source verification for data integrity and write procedural documentation to support analyst onboarding.'
  },
  {
    dates: 'Mar 2024 — Apr 2025',
    role: 'Senior Process Executive — Financial Services',
    org: 'Infosys BPM · Manila, Philippines',
    details: 'Maintained financial-service records under strict SLA and audit standards through consistent verification and clear documentation.'
  },
  {
    dates: 'Sep 2021 — Mar 2023',
    role: 'Knowledge Technical Writer',
    org: 'Insight Direct · Manila, Philippines',
    details: 'Worked with subject experts to write and maintain searchable technical guides, procedures and knowledge-base articles, running content audits to keep documentation accurate.'
  },
  {
    dates: '2011 — Dec 2023',
    role: 'Customer Service & Technical Support Specialist',
    org: 'IntouchCX, SYKES & other BPO companies · Manila, Philippines',
    details: 'Handled multi-channel customer support and technical troubleshooting across telecom, insurance and financial services using Zendesk, Salesforce and CRM tools, documenting cases and escalation steps.'
  }
];

const CREDENTIALS = [
  {
    title: 'Google AI Professional Certificate',
    issuer: 'Google Career Certificates / Coursera · August 2026 · Credential ID 2VVHEY7DVHBG',
    details: 'Eight courses covering prompt patterns, responsible AI, research, technical communication, content creation, data analysis, web app building and edge deployment.',
    links: [
      { label: 'Verify on Coursera', href: contact.courseraVerifyUrl, external: true },
      { label: 'View certificate PDF', href: contact.certificateUrl, external: false }
    ]
  },
  {
    title: 'EF SET C2 English Proficiency Certificate',
    issuer: 'Score: 75 / 100 · CEFR C2 (Proficient)',
    details: 'Highest CEFR reading and listening proficiency band.',
    links: []
  },
  {
    title: 'Bachelor of Business Administration — Finance',
    issuer: 'New Era University · Manila, Philippines · 2006–2010',
    details: 'Undergraduate degree in business administration and finance.',
    links: []
  }
];

module.exports = {
  PORTRAIT,
  WRITING_SAMPLE,
  WEB_PROJECTS,
  VIDEO_STUDIES,
  EXPERIENCE_HIGHLIGHTS,
  CAREER_TIMELINE,
  CREDENTIALS
};
