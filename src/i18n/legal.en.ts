import { HOSTED_SERVICE, type LegalDocuments } from "@/i18n/legal";

const { operator, domain, contact } = HOSTED_SERVICE;

export const legalEN: LegalDocuments = {
  terms: {
    intro:
      "A subscription price goes up. A clause disappears. SilentDiff helps you find the passages that changed between two readings of a public page. These terms explain what to expect and how to use the service responsibly.",
    sections: [
      {
        id: "service",
        title: "Who runs SilentDiff",
        paragraphs: [
          `${operator} is the international collective that runs the service at ${domain}. These terms govern your use of that site. People who install the open-source software on their own servers set the terms for their own services.`,
          "You can browse the catalogue and documentation without an account. By creating an account, you agree to these terms. If you act for an organisation, make sure you have authority to bind it. You must be able to enter this agreement or have the permission the law requires in your situation.",
        ],
      },
      {
        id: "account",
        title: "Your account",
        paragraphs: [
          "Use an email address you control. Depending on the available options, you can sign in with a password, Google or Context.dev. Signing in through an identity provider for the first time can create your account. We may ask you to confirm your email before activating a watch.",
          "If you already have an account, sign in as usual before linking Google from your profile. Keep your sign-in details and recovery links private. If you suspect someone else has gained access, change your password if you have one and let us know promptly.",
        ],
      },
      {
        id: "monitoring",
        title: "What a watch measures",
        paragraphs: [
          "You select a page and confirm the watch. Check the domain, language, region and plan. A company can publish several versions of its terms. A catalogue entry may fall out of date.",
          "For a new source, the first successful capture becomes the baseline. We compare the text in subsequent captures. People following the same page can share the baseline and checks. Access to a comparison depends on your watch at the time we detected the change.",
          "The observation date records when SilentDiff saw a difference. The publisher may have posted the text earlier or set a later effective date. Signing up does not reconstruct older versions.",
        ],
      },
      {
        id: "duration",
        title: "Cost, duration and alerts",
        paragraphs: [
          "The hosted service is currently free. Watches run for a limited time. Check the expiry date in your workspace. You can pause, resume, cancel or manually renew a watch. Expiry never triggers a charge. Any future paid offer would require your agreement to its price and terms first.",
          "We check periodically, usually once a day. Quotas may limit new searches and watches. A blocked request, redirect, script-dependent page or outage can delay or prevent a capture. A change that the publisher reverses between checks can go unnoticed.",
          "The first check sets a baseline. You can opt in to emails about changes and repeated check failures when you add a watch or in your profile. You can test or turn off emails without stopping your watches. Messages may be delayed or filtered. Account recovery links remain available.",
        ],
      },
      {
        id: "interpretation",
        title: "How to read an alert",
        paragraphs: [
          "A menu moving or punctuation changing can show up in a comparison. An automated summary may miss an exception or suggest the wrong consequence. Check the excerpts and the publisher’s page before cancelling, paying or making a legal decision.",
          "Comparisons and summaries cannot establish legal validity or the author’s intentions. Ask a qualified professional for advice about your circumstances. A page may change without an alert reaching you. The absence of a public announcement does not tell you whether the publisher contacted you privately.",
        ],
      },
      {
        id: "rules",
        title: "Acceptable use",
        paragraphs: [
          "Submit only public pages that permit automated access. Respect the rights of individuals and publishers and the site’s access rules. If a page requires an account or a personal link, keep it out of SilentDiff.",
        ],
        details: [
          [
            "Confidential links",
            "Never submit a token, password, signed URL, medical record, personal invoice or private document. Check any parameters after the question mark as well.",
          ],
          [
            "Respect for others",
            "Do not use the service to compile dossiers on people, harass them or expose sensitive information.",
          ],
          [
            "Security and resources",
            "Do not bypass access controls, quotas or a site’s protections. Do not attempt to read another user’s watches, disrupt the service or misuse its resources.",
          ],
        ],
      },
      {
        id: "content",
        title: "Rights in documents and software",
        paragraphs: [
          "Publishers and other rights holders keep their rights in the material and brands. A catalogue listing does not imply endorsement. Check your rights before republishing excerpts.",
          "You keep your rights in the labels you submit. You allow us to store and use them to identify, share and display watched sources. To ask us to correct or remove material, give us the public URL, the passage and the reason for your request.",
          "The SilentDiff source code is available under the Apache License 2.0. This grants no additional rights to monitored documents, trademarks or third-party services. The Context.dev ambassador programme provides the project with credits for page discovery and monitoring.",
        ],
        links: [
          [
            "Source code and Apache License 2.0",
            "https://github.com/MENGUEDAVIS/silentdiff/blob/main/LICENSE",
          ],
        ],
      },
      {
        id: "closure",
        title: "Suspension and closure",
        paragraphs: [
          "We may limit a feature or suspend a watch or account to address abuse, a security risk, a binding legal request or technical unavailability. You can ask our team for the reasons and request a review.",
          `Choose “Delete my account” in your profile. Enter the code we email you in the session where you requested it and confirm your choice. Deletion is permanent. It ends your sessions and personal watches. If you can no longer access your account, email ${contact}.`,
        ],
        links: [["Data retention and deletion", "/en/privacy#retention"]],
      },
      {
        id: "disputes",
        title: "Responsibility and disputes",
        paragraphs: [
          "Monitoring may be interrupted and results may be incomplete. If a deadline matters, also check with the publisher directly. Each party remains responsible for its actions under applicable law. Nothing in these terms limits mandatory rights, warranties or remedies.",
          "If something goes wrong, tell us which page was involved, when and what happened. Leave out confidential details. You remain free to contact the competent authority or bring a claim before a court with jurisdiction under the rules that apply to you.",
          "The version date appears at the top of this page. We will tell you before a material change to your rights or obligations takes effect, subject to urgent legal or security measures. We will seek your agreement when required.",
        ],
      },
    ],
  },
  privacy: {
    intro:
      "Following a public page is a personal choice. Other subscribers can compare the same text without gaining access to your account. This policy explains what we keep, what our providers receive and how you can exercise your rights.",
    sections: [
      {
        id: "scope",
        title: "Who decides how data is used",
        paragraphs: [
          `${operator} is the international collective that runs ${domain} and decides how to use the data described here. Contact us at ${contact} about the hosted service even if you don’t have an account.`,
          "If you use a copy on another domain, contact its operator. Identity providers and websites you visit directly also have their own policies.",
        ],
      },
      {
        id: "data",
        title: "Information we use",
        paragraphs: [
          "You can read the catalogue, guides and these policies without signing up. A personal watch requires information about your account and the page you choose.",
        ],
        details: [
          [
            "Account",
            "Email address and verification status, internal identifier, display name, language, alert preferences, account dates and status. If you choose a password, we store a salted hash of it.",
          ],
          [
            "Preferences and saved answers",
            "You can save your country, activity, topics and services in your account. Your saved country is preselected in your workspace. You can clear it before sending your question to Amazon Bedrock. Your activity remains optional. We also use your country to skip email alerts clearly limited to another territory. Topics and services provide shortcuts. If you save an answer, we keep your question, the details used, the answer and dated excerpts. You can clear your preferences and delete each saved copy separately. Deleting your account removes these records.",
          ],
          [
            "Searches and watches",
            "Domain, URL and any parameters, titles, topics, region, selected pages, watch status, creation, last update and expiry dates. A domain search can contact the site. Previewing a direct link sends the address to SilentDiff for analysis. Activation can then trigger a request to the publisher.",
          ],
          [
            "Public documents",
            "We keep the extracted public text, its fingerprint, observation dates, differences and any summaries. The text may include names and contact details. We may also store the latest change signal from Context.dev, its date, fingerprint and the number of lines added or removed.",
          ],
          [
            "Operations",
            "Our server and hosting providers process connection information such as IP address, browser, requested page and time. When your profile has no country, SilentDiff may estimate the connection country from your IP address to show local monitoring. This lookup runs on our server without saving the result to your profile. A VPN can affect the estimate. Logs can contain errors and URLs. We also record notification attempts, their status and technical identifiers to avoid duplicates.",
          ],
        ],
      },
      {
        id: "google",
        title: "When you choose Google",
        paragraphs: [
          "When you choose “Continue with Google”, you authorise Google to give us a stable identifier, your email and verification status, and your name and profile picture URL when available. We request only openid, email and profile. We have no access to Gmail, Drive, your calendar or your contacts.",
          "We check whether you use Gmail or Google confirms a managed organisation domain to decide whether to ask for additional mailbox verification. Our server verifies your identity. We use this information to create or find your account, prevent duplicates, display your profile and deliver service messages. We keep the profile information without storing Google tokens in our database. When you view your picture, your browser requests it from Google, which receives your IP address.",
          "AWS hosts Google account information with the rest of your profile. Resend receives your address to deliver email. We do not use Google profile data for advertising, resale, site discovery or model training. Automated summaries concern the monitored document.",
          "You can remove access in your Google Account. Set up another way to sign in first, for example by using password recovery to create a password. Removing access does not close your SilentDiff account, delete previously received data or end an active SilentDiff session.",
        ],
        links: [
          [
            "Manage Google connections",
            "https://myaccount.google.com/connections",
          ],
          [
            "Google privacy policy",
            "https://policies.google.com/privacy?hl=en",
          ],
        ],
      },
      {
        id: "purposes",
        title: "Why we process data",
        paragraphs: [
          "The legal basis depends on the rules that apply to you. We rely on the following grounds where those rules allow them.",
        ],
        details: [
          [
            "Providing the service",
            "Fulfilling our agreement requires us to identify you, manage your choices, preserve comparisons and send requested alerts. Personal watches may be unavailable without a verifiable email address.",
          ],
          [
            "Security and continuity",
            "We have a legitimate interest in protecting accounts, preventing abuse and maintaining a shared baseline. Subject to your rights, we use technical checks and keep records needed for diagnosis and comparison.",
          ],
          [
            "Your choices",
            "You choose your sign-in method and email preferences. Where processing relies on consent, you can withdraw it for future processing. Your Google sign-in authorisation covers the information described above.",
          ],
          [
            "Legal duties",
            "We may need to keep or disclose specific records to comply with a legal obligation or a binding request from a competent authority.",
          ],
        ],
      },
      {
        id: "providers",
        title: "Who receives what",
        paragraphs: [
          "People operating and supporting the service can access data needed for their work. The administration panel includes sources, their status and subscriber counts. A URL or label may be reused for other subscribers or selected for the catalogue. Submit public links only.",
        ],
        details: [
          [
            "AWS Lightsail",
            "The application and its PostgreSQL database are hosted in Northern Virginia, United States. AWS also provides backup storage.",
          ],
          [
            "Context.dev",
            "Once you confirm a reading, Context.dev may receive the service domain, topic and public links to read. We keep the wording of your question out of these requests. For a watch we also send the necessary settings. Change detection requires Context.dev to keep a copy of the page text. Unless different terms apply, Context.dev may reuse requests to improve its services, including training models. Signing in with Context.dev gives us an identifier and a verified email address.",
          ],
          [
            "Monitored websites",
            "Publishers receive requests for the URL from our servers or providers. When you follow a link to a publisher, your browser contacts that site directly.",
          ],
          [
            "Amazon Bedrock",
            "For one-off Before You Agree readings outside demo mode, we store the latest readable copy of each public page separately from accounts. For eligible public terms and privacy pages, we also retain versions and index their text. A copy may be reused for another reading for up to 24 hours. Country comparison selections stay on the page. We count browsers using a pseudonymous identifier and limit readings by browser and hashed network address. To count visits, your browser stores a timestamp in the current tab. After 30 minutes of inactivity, a new visit is counted. Free-form questions are kept temporarily in memory to display your result. Only the topic is counted in analytics. Amazon Bedrock may receive your question, language and the full text of the public pages, in one or more parts. Our library may recheck public documents using Context.dev, including after account deletion. Only a separate personal watch can send you alerts. When summaries are enabled, the model receives the language, title, URL and selected changed passages. The passages may contain personal information. The model does not decide your rights or your access to the account.",
          ],
          [
            "Resend",
            "Resend processes the recipient’s address, subject, message body, links and delivery information. An alert may include the publisher’s name and excerpts from the document.",
          ],
        ],
        links: [
          ["AWS", "https://aws.amazon.com/privacy/"],
          ["Context.dev", "https://www.context.dev/privacy"],
          [
            "Amazon Bedrock",
            "https://docs.aws.amazon.com/bedrock/latest/userguide/data-protection.html",
          ],
          ["Resend", "https://resend.com/legal/privacy-policy"],
        ],
      },
      {
        id: "transfers",
        title: "International processing",
        paragraphs: [
          "Hosting in the United States, our providers and our international team may involve processing outside your country. Data protection rules can differ between countries. Contact us to ask about the destinations and safeguards that apply to your situation, or to request a copy of those safeguards where available.",
          "Keep confidential information out of titles and URLs. A private sharing link can expose its contents to anyone receiving it, even if it opens without a password.",
        ],
      },
      {
        id: "retention",
        title: "Retention and security",
        paragraphs: [
          "The hosted site uses HTTPS. We check access to comparisons and validate sessions on the server. A link or session can expire before its technical record is removed.",
        ],
        details: [
          [
            "Profile and preferences",
            "When you confirm deletion, we remove your profile, linked sign-in methods, sessions, watches and individual alert history from the live database. Inactivity alone does not close an account.",
          ],
          [
            "Watches and comparisons",
            "A stopped watch can remain in your history until you delete your account. Public documents and shared comparisons can remain available to other subscribers. There is currently no automatic purge of these archives.",
          ],
          [
            "Temporary access",
            "Sessions last up to 12 hours. External sign-in requests and deletion codes expire after 10 minutes. We store a hash of the code and allow up to five attempts in the original session. Password reset links last 1 hour, verification links 24 hours and unsubscribe links 90 days. Technical records may remain after expiry.",
          ],
          [
            "Incidents and backups",
            "Records needed for a legal duty or a dispute may remain for the required period. Logs and backups have separate retention cycles. A record may disappear from the active database before it disappears from backups.",
          ],
        ],
      },
      {
        id: "rights",
        title: "Your choices and rights",
        paragraphs: [
          "Your profile lets you download your account information, preferences, watches and saved answers. You can also opt into one tip per week. We store your consent date and chosen language. Unsubscribe in your profile or from any tip email without changing monitoring alerts.",
          "In your profile you can update your name, language and alert settings or delete your account. To stop alerts, confirm the unsubscribe link in an email or use your mail app’s unsubscribe option. Turning alerts back on applies to future changes.",
          `To access or correct your information, request a copy, portability, restriction or deletion, or object to processing, email ${contact}. Write from your account address if possible. We may ask for proportionate verification. Never send us passwords or codes.`,
          "If your information appears on a monitored page, identify the public URL and the passage. You can ask us to review our copies without opening an account. Only the publisher can change the original page.",
          "We assess requests under the rights, deadlines and exceptions that apply to you. You may complain to the competent data protection authority or seek a remedy in a court with jurisdiction.",
        ],
        links: [["How cookies and local storage work", "/en/cookies"]],
      },
      {
        id: "updates",
        title: "Policy changes",
        paragraphs: [
          "We show the version date at the top of this page. We will tell you about material changes. Before using information from Google for a new purpose, we will explain that use and ask for your agreement.",
        ],
      },
    ],
  },
  cookies: {
    intro:
      "When you return from Google, SilentDiff needs to recognise the sign-in request you started in this browser. When you choose dark mode, your browser remembers the setting. These two features use different kinds of storage.",
    sections: [
      {
        id: "session",
        title: "Sign-in cookies",
        paragraphs: [
          "Your browser sends these cookies to our server to open or protect a session. Page scripts cannot read them. The hosted site transmits them over HTTPS. SilentDiff sets no advertising or third-party audience measurement cookies.",
        ],
        details: [
          [
            "silentdiff_session",
            "Keeps you signed in for up to 12 hours. The signed cookie includes your account identifier, email, role and expiry. Signing out removes it from the browser.",
          ],
          [
            "__Host-silentdiff_google",
            "For up to 10 minutes, lets us check the return from Google and recover your language and intended destination. The server binds the request to your browser and consumes it on a valid return. In local development without HTTPS, the name can be silentdiff_google.",
          ],
          [
            "silentdiff_ctx_oauth",
            "For up to 10 minutes, lets us verify the return from Context.dev if you choose that sign-in method. Your browser sends it only to the return path for that provider.",
          ],
        ],
      },
      {
        id: "storage",
        title: "Preferences and unfinished entries",
        paragraphs: [
          "Your browser keeps these entries in site storage. Unlike cookies, they do not travel automatically with every request.",
        ],
        details: [
          [
            "silentdiff_theme",
            "Local storage remembers light or dark mode until you replace that choice or clear the site’s data.",
          ],
          [
            "silentdiff.pendingLink",
            "The tab’s session storage can keep a URL and your labels while you sign in. The app can clear the selection after activation or a change of input mode. It normally disappears when the tab session ends. Previewing or monitoring sends the page address to the server.",
          ],
        ],
      },
      {
        id: "external",
        title: "Other websites",
        paragraphs: [
          "Choosing Google or Context.dev takes you to the provider’s site, where its own cookies may apply. If your profile shows a Google picture, your browser also contacts Google’s image server. SilentDiff serves the button logo and font locally.",
        ],
        links: [
          [
            "Google’s cookie policy",
            "https://policies.google.com/technologies/cookies?hl=en",
          ],
          ["Context.dev privacy policy", "https://www.context.dev/privacy"],
        ],
      },
      {
        id: "controls",
        title: "Clearing or blocking storage",
        paragraphs: [
          "To end a session, sign out of SilentDiff first. In your browser’s privacy settings, find this site’s domain and clear its cookies and site storage. On a shared device, also close the tabs and sign out of the identity provider.",
          "Blocking sign-in cookies can prevent access to your workspace. Blocking browser storage can cause you to lose your theme or an unfinished entry. Clearing site data does not close your account or stop watches on the server.",
        ],
        links: [
          ["Access your information or request deletion", "/en/privacy#rights"],
        ],
      },
    ],
  },
};
