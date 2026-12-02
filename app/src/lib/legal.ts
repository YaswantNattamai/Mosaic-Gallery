/**
 * Privacy policy and terms of use, shown at /privacy and /terms (public: no sign-in needed).
 * Written from what the app and server actually do. Keep it in step with the product rules: when what we
 * collect or how long we keep it changes (e.g. ads, payments, a new provider), update this and LAST_UPDATED.
 *
 * TODO before launch: fill in CONTACT_EMAIL (and the provider names in "Who else handles your data").
 */
export const CONTACT_EMAIL = ""; // e.g. privacy@your-domain.com
export const LAST_UPDATED = "2 December 2026";

export const contact = () => CONTACT_EMAIL || "the contact email on our website";

export type LegalBlock = string | { bullets: string[] };
export type LegalSection = { heading: string; body: LegalBlock[] };

export const PRIVACY: LegalSection[] = [
  {
    heading: "The short version",
    body: [
      "Mosaic Gallery is a photo album app. We keep what you put into online albums so you and the people you invite can see it, and we keep it only as long as the album exists. Offline albums never leave your device. We don't sell your data and there are no ads or tracking tools in the app today.",
    ],
  },
  {
    heading: "What we collect",
    body: [
      { bullets: [
        "Your email address, to sign you in with one-time codes and to send album warnings. Sign-in codes are stored scrambled (hashed) and expire after 10 minutes.",
        "Your name, if you add one in Settings. It's shown to people in your albums instead of your email.",
        "Photos you add to online albums, as the original files, unchanged. Original files can contain information your camera saved, such as the camera model and, if location was turned on, where the photo was taken. Anyone in the album can see and download the originals.",
        "A smaller copy of each photo, made on your device, used to load the photo grid faster.",
        "Details you or other members add: album names, titles, descriptions, tags, folders, album covers, the date a photo was taken, and a fingerprint of each file (used to skip duplicates).",
        "Who is in each album and their role, and invite links. Invite passwords are stored scrambled (hashed).",
        "Reports: when someone reports a photo or person, we keep the report, who sent it, who it's about and the reason.",
        "Technical records: our servers log requests (including IP addresses) to keep the service secure and fix problems.",
      ] },
      "We don't collect your contacts or track your location. The app only sees the photos you pick in your phone's photo picker, and only uses the camera when you choose to take a photo.",
    ],
  },
  {
    heading: "Offline albums",
    body: [
      "Offline albums are stored only on your phone, or in your browser on the website. We never receive them. They leave your device only if you choose to: by copying one to an online album, or by downloading or sharing it as a .mosaic file.",
    ],
  },
  {
    heading: "How we use it",
    body: [
      { bullets: [
        "To run the app: storing albums, showing them to their members, sign-in and invites.",
        "To email you about your albums, for example before a free album is deleted.",
        "To keep Mosaic safe: looking at reported photos and people, removing content that breaks our rules, and suspending accounts.",
      ] },
      "We don't sell your data, and we don't use your photos to train AI models or for advertising. If we ever add ads or payments, we'll update this policy first.",
    ],
  },
  {
    heading: "Who can see your photos",
    body: [
      { bullets: [
        "People in the album: the creator, admins and (in Premium albums) viewers. You decide who joins by sharing invite links.",
        "The Mosaic team, only to look into a report or a legal request.",
      ] },
    ],
  },
  {
    heading: "Who else handles your data",
    body: [
      "We use a few service providers to run Mosaic. They handle data only on our instructions:",
      { bullets: [
        "Cloud storage for photos (Cloudflare R2).",
        "An email delivery service, for sign-in codes and album emails.",
        "A hosting provider and database, for the app's server.",
      ] },
      "These providers may store data outside India. We may also share information when the law requires it.",
    ],
  },
  {
    heading: "How long we keep it",
    body: [
      { bullets: [
        "Free online albums are deleted, with all their photos, 7 days after they're created. We email you before that happens.",
        "Premium albums are deleted when their paid period ends.",
        "Photos waiting for approval are deleted if nobody reviews them within 7 days. Rejected photos are deleted straight away.",
        "Deleting a photo or album removes the files from our storage.",
        "If you delete your account, albums you created are deleted with all their photos. Photos you added to other people's albums stay there (shown as from a deleted account) unless you delete them first.",
        "Reports and server logs are kept only as long as needed for safety, security and legal reasons.",
      ] },
    ],
  },
  {
    heading: "Your choices and rights",
    body: [
      { bullets: [
        "See and change your details: your name in Settings, and titles, tags and descriptions in your albums.",
        "Download photos at any time: single photos from any album you're in, and whole albums as .mosaic files if you're the creator or an admin. Offline albums can always be downloaded.",
        "Delete your account: Settings → Delete account, in the app or on the website.",
        `Ask us anything about your data, or ask for a copy or correction: write to ${"{contact}"}.`,
      ] },
    ],
  },
  {
    heading: "On your device",
    body: [
      "The app keeps you signed in by storing a sign-in token on your device (in the phone's secure storage, or in your browser's local storage on the website), along with your light or dark theme choice and any offline albums. Signing out removes the token. We don't use cookies for tracking.",
    ],
  },
  {
    heading: "Security",
    body: [
      "Everything between the app and our servers is encrypted (HTTPS). Photos are reached through links that stop working after a short time. No system is perfectly secure, so keep your own copies of photos that matter to you.",
    ],
  },
  {
    heading: "Age",
    body: ["Mosaic is for people aged 18 and over."],
  },
  {
    heading: "Changes and contact",
    body: [
      "If we change this policy, we'll update the date at the top, and tell you in the app or by email if the change is important.",
      `Questions, requests or complaints about your data: ${"{contact}"}.`,
    ],
  },
];

export const TERMS: LegalSection[] = [
  {
    heading: "Using Mosaic",
    body: [
      "These terms apply when you use the Mosaic Gallery app or website. By signing in, you agree to them and to our privacy policy. You must be 18 or older.",
    ],
  },
  {
    heading: "What you can't share",
    body: [
      "Don't upload, share or invite people to see anything that:",
      { bullets: [
        "is illegal, or shows or encourages illegal activity",
        "is sexually explicit, or sexualises anyone under 18 (we report this to the authorities)",
        "is hateful, threatening, harassing or bullying",
        "shows someone in a private or intimate situation without their consent",
        "you don't have the right to share, such as other people's copyrighted photos",
        "is spam, a scam, or harmful software",
      ] },
      "Anyone in an album can report a photo or a person. We review reports, and we can remove content and suspend or delete accounts that break these rules, with or without warning.",
    ],
  },
  {
    heading: "Your photos",
    body: [
      "Your photos stay yours. You give us permission to store them, make smaller copies, and show them to the people in the albums you add them to, only so we can run Mosaic. That permission ends when they're deleted.",
      "Everyone in an album can see and download its photos, so only add photos you're happy for those people to have.",
    ],
  },
  {
    heading: "Albums and plans",
    body: [
      { bullets: [
        "Free online albums are deleted 7 days after they're created. Download a .mosaic file if you want to keep the photos.",
        "Premium albums last for the period you've paid for, and are deleted when it ends.",
        "Offline albums live only on your device or in your browser. Clearing the app's or browser's data deletes them, so keep a .mosaic backup.",
      ] },
    ],
  },
  {
    heading: "No guarantees",
    body: [
      "We work hard to keep Mosaic running and your photos safe, but the service is provided as it is, without guarantees. Keep your own copies of photos that matter to you. As far as the law allows, we aren't responsible for lost data or for indirect losses from using Mosaic.",
    ],
  },
  {
    heading: "Changes, ending and law",
    body: [
      "We may change these terms or the app. If a change is important, we'll tell you in the app or by email. You can stop using Mosaic and delete your account at any time.",
      "These terms are governed by the laws of India.",
      `Questions: ${"{contact}"}.`,
    ],
  },
];
