// The one registry of the application: SITE carries the brand strings and origin, PAGES carries one
// row per route of the architecture's Routes table. The nav, the footer, the sitemap, robots.txt and
// the Open Graph image all read this file, so a page cannot exist in one and be missing in another.

export type PageAuth = "public" | "user";
export type PageNav = "marketing" | "app" | "legal" | "none";
export type FooterGroup = "product" | "company" | "legal";

export interface SitePage {
  /** The route on the Worker. */
  path: string;
  /** The page title, without the site suffix. */
  title: string;
  /** The meta description and the Open Graph description. */
  description: string;
  auth: PageAuth;
  nav: PageNav;
  /** Whether the public sitemap lists the page. Private routes are never listed. */
  sitemap: boolean;
  /** The short label used by the nav and the footer. */
  label?: string;
  /** The public top nav lists the row when true. */
  publicNav?: boolean;
  /** A different label in the public nav, such as "Sample meeting" for the sample route. */
  publicNavLabel?: string;
  /** The primary app navigation shows the row when true. */
  appNav?: boolean;
  /** The footer columns that list the row. */
  footer?: FooterGroup[];
  /** A different label in the footer. */
  footerLabel?: string;
}

export const SITE = {
  name: "MeetScript",
  tagline: "Minutes with receipts",
  description:
    "A personal meeting agent for Google Meet. It attends visibly, records with consent and writes minutes you can check against what was said.",
  origin: "https://meetscript.divineweb.co",
  contact: "hello@meetscript.app",
} as const;

export const PAGES: SitePage[] = [
  {
    path: "/",
    title: `${SITE.name}: ${SITE.tagline}`,
    description: SITE.description,
    auth: "public",
    nav: "marketing",
    sitemap: true,
    label: "How it works",
    publicNav: true,
    footer: ["product"],
  },
  {
    path: "/app",
    title: "Home",
    description: "Your meeting agent, the meetings it attended and the minutes it wrote.",
    auth: "user",
    nav: "app",
    sitemap: false,
    label: "Home",
    appNav: true,
  },
  {
    path: "/sample",
    title: "Sample meeting",
    description:
      "A sample meeting with cited minutes, so you can see how MeetScript works before you sign up.",
    auth: "public",
    nav: "marketing",
    sitemap: true,
    label: "Sample meeting",
    publicNav: true,
    publicNavLabel: "Sample meeting",
    footer: ["product"],
    footerLabel: "Sample meeting",
  },
  {
    path: "/sign-in",
    title: "Sign in",
    description: "Enter your work email and we send a six digit code.",
    auth: "public",
    nav: "none",
    sitemap: false,
    label: "Sign in",
    footer: ["product"],
  },
  {
    path: "/privacy",
    title: "Privacy",
    description: "What MeetScript stores, where it lives, how long it stays and how deletion works.",
    auth: "public",
    nav: "legal",
    sitemap: true,
    label: "Privacy",
    publicNav: true,
    footer: ["legal"],
  },
  {
    path: "/about",
    title: "About",
    description: "Who makes MeetScript, how the meeting agent works and the honest limits of the preview.",
    auth: "public",
    nav: "legal",
    sitemap: true,
    label: "About",
    publicNav: true,
    footer: ["company"],
  },
  {
    path: "/terms",
    title: "Terms",
    description: "Authorized use, recording duties, AI output limits and availability for MeetScript.",
    auth: "public",
    nav: "legal",
    sitemap: true,
    label: "Terms",
    footer: ["legal"],
  },
  {
    path: "/signed-out",
    title: "Signed out",
    description: "You are signed out of MeetScript.",
    auth: "public",
    nav: "none",
    sitemap: false,
    label: "Signed out",
  },
  {
    path: "/sign-in/code",
    title: "Enter your code",
    description: "Enter the six digit code from the email that MeetScript sent you.",
    auth: "public",
    nav: "none",
    sitemap: false,
    label: "Code",
  },
  {
    path: "/account",
    title: "Account",
    description: "Your profile, verified email, signed-in devices and the way out.",
    auth: "user",
    nav: "app",
    sitemap: false,
    label: "Account",
  },
  {
    path: "/onboarding",
    title: "Set up your agent",
    description: "Create your workspace, approve the recording disclosure and meet your agent.",
    auth: "user",
    nav: "none",
    sitemap: false,
    label: "Onboarding",
  },
  {
    path: "/app/meetings",
    title: "Meetings",
    description: "Search and filter every meeting your agent attended, with its date and status.",
    auth: "user",
    nav: "app",
    sitemap: false,
    label: "Meetings",
    appNav: true,
  },
  {
    path: "/app/meetings/:id",
    title: "Meeting",
    description: "The status, cited minutes, transcript, audio, actions and recap of one meeting.",
    auth: "user",
    nav: "none",
    sitemap: false,
    label: "Meeting",
  },
  {
    path: "/app/chat",
    title: "Chat",
    description: "Ask a question across authorized meetings and follow each claim to its source.",
    auth: "user",
    nav: "app",
    sitemap: false,
    label: "Chat",
    appNav: true,
  },
  {
    path: "/app/actions",
    title: "Actions",
    description: "Review, edit and complete the actions the minutes found, with their sources.",
    auth: "user",
    nav: "app",
    sitemap: false,
    label: "Actions",
    appNav: true,
  },
  {
    path: "/app/agent",
    title: "Agent",
    description: "Your agent's address, name and status, its default workspace and approved organizers.",
    auth: "user",
    nav: "app",
    sitemap: false,
    label: "Agent",
  },
  {
    path: "/app/inbox",
    title: "Inbox",
    description: "Invitations the agent received. Approve, bind to a workspace, or reject.",
    auth: "user",
    nav: "app",
    sitemap: false,
    label: "Inbox",
    appNav: true,
  },
  {
    path: "/app/scheduled",
    title: "Scheduled",
    description: "Upcoming attendance by day in your time zone, with conflicts and cancellations.",
    auth: "user",
    nav: "app",
    sitemap: false,
    label: "Scheduled",
    appNav: true,
  },
  {
    path: "/app/settings/workspace",
    title: "Workspace settings",
    description: "The workspace name and the owner controls.",
    auth: "user",
    nav: "app",
    sitemap: false,
    label: "Workspace",
  },
  {
    path: "/app/settings/members",
    title: "Members",
    description: "Verified members, their roles, invitations and revocation.",
    auth: "user",
    nav: "app",
    sitemap: false,
    label: "Members",
  },
  {
    path: "/app/settings/privacy",
    title: "Privacy settings",
    description: "Retention, the disclosure version, export and deletion of workspace content.",
    auth: "user",
    nav: "app",
    sitemap: false,
    label: "Privacy",
  },
  {
    path: "/app/settings/usage",
    title: "Usage",
    description: "Captured, reserved and remaining minutes, concurrency and duration caps.",
    auth: "user",
    nav: "app",
    sitemap: false,
    label: "Usage",
  },
  {
    path: "/app/settings/delivery",
    title: "Delivery",
    description: "The approved recipient policy, sender setup, guest link access and delivery history.",
    auth: "user",
    nav: "app",
    sitemap: false,
    label: "Delivery",
  },
];

const PUBLIC_NAV_ORDER = ["/", "/privacy", "/about", "/sample"];
export const PUBLIC_NAV: SitePage[] = PUBLIC_NAV_ORDER.map((path) =>
  PAGES.find((page) => page.path === path),
).filter((page): page is SitePage => Boolean(page?.publicNav));
export const APP_NAV = PAGES.filter((page) => page.appNav);

/** The public pages the sitemap lists, in registry order. */
export const SITEMAP_PAGES = PAGES.filter((page) => page.sitemap);

/** The robots.txt body. Keep public/robots.txt in step with it. */
export const ROBOTS = [
  "User-agent: *",
  "Disallow: /app",
  "Disallow: /account",
  "Disallow: /api",
  "Disallow: /auth",
  "",
  `Sitemap: ${SITE.origin}/sitemap.xml`,
  "",
].join("\n");

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (char) => {
    if (char === "<") return "&lt;";
    if (char === ">") return "&gt;";
    if (char === "&") return "&amp;";
    if (char === "'") return "&apos;";
    return "&quot;";
  });
}

/** The sitemap document; the endpoint and the tests both call this one function. */
export function sitemapXml(origin: string = SITE.origin): string {
  const urls = SITEMAP_PAGES.map(
    (page) => `  <url><loc>${escapeXml(`${origin}${page.path}`)}</loc></url>`,
  ).join("\n");
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    urls,
    "</urlset>",
    "",
  ].join("\n");
}
