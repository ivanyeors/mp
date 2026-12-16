import { JWT } from "google-auth-library";
import type { EmailTransport, OutgoingEmail, SendingDomain, TransportResult } from "./types";

const RESEND_DOMAINS_TIMEOUT_MS = 5000;

export function resendErrorText(body: string): string {
  try {
    const parsed = JSON.parse(body) as { name?: unknown; message?: unknown };
    if (typeof parsed?.message === "string" && parsed.message) {
      return typeof parsed.name === "string" && parsed.name ? `${parsed.name}: ${parsed.message}` : parsed.message;
    }
  } catch {
    return body;
  }
  return body;
}

export class ConsoleTransport implements EmailTransport {
  readonly name = "console";

  async send(email: OutgoingEmail): Promise<TransportResult> {
    console.info(
      `[email:console] to=${email.to}${email.cc?.length ? ` cc=${email.cc.join(",")}` : ""} from=${email.from} subject="${email.subject}"${email.attachments?.length ? ` attachments=${email.attachments.map((a) => a.filename).join(",")}` : ""}`
    );
    return { id: `console_${Date.now()}` };
  }
}

export class ResendTransport implements EmailTransport {
  readonly name = "resend";

  constructor(private readonly apiKey: string) {}

  async send(email: OutgoingEmail): Promise<TransportResult> {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: email.from,
        to: [email.to],
        ...(email.cc?.length ? { cc: email.cc } : {}),
        ...(email.replyTo?.length ? { reply_to: email.replyTo } : {}),
        subject: email.subject,
        html: email.html,
        text: email.text,
        ...(email.headers ? { headers: Object.fromEntries(extraHeaders(email.headers)) } : {}),
        ...(email.attachments?.length
          ? { attachments: email.attachments.map((a) => ({ filename: a.filename, content: a.content.toString("base64") })) }
          : {}),
      }),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Resend send failed (${res.status}): ${resendErrorText(detail)}`);
    }

    const json = (await res.json().catch(() => ({}))) as { id?: string };
    return { id: json.id };
  }

  async sendingDomains(): Promise<SendingDomain[]> {
    const res = await fetch("https://api.resend.com/domains", {
      headers: { Authorization: `Bearer ${this.apiKey}` },
      signal: AbortSignal.timeout(RESEND_DOMAINS_TIMEOUT_MS),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Resend domains failed (${res.status}): ${resendErrorText(detail)}`);
    }
    const json = (await res.json().catch(() => null)) as { data?: unknown } | null;
    if (!Array.isArray(json?.data)) throw new Error("Resend domains failed: the answer was not a list");
    return json.data.flatMap((d: { name?: unknown; status?: unknown }) =>
      typeof d?.name === "string" && typeof d?.status === "string" ? [{ name: d.name.toLowerCase(), status: d.status }] : [],
    );
  }
}

export class GmailTransport implements EmailTransport {
  readonly name = "gmail";
  private readonly jwt: JWT;

  constructor(
    private readonly clientEmail: string,
    privateKey: string,
    private readonly sender: string
  ) {
    this.jwt = new JWT({
      email: clientEmail,
      key: privateKey.replace(/\\n/g, "\n"),
      scopes: ["https://www.googleapis.com/auth/gmail.send"],
      subject: sender,
    });
  }

  async send(email: OutgoingEmail): Promise<TransportResult> {
    const { token } = await this.jwt.getAccessToken();
    if (!token) {
      throw new Error("Gmail transport: failed to obtain access token");
    }

    const raw = buildRawMessage({ ...email, from: email.from || this.sender });

    const res = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ raw }),
      }
    );

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Gmail send failed (${res.status}): ${detail}`);
    }

    const json = (await res.json().catch(() => ({}))) as { id?: string };
    return { id: json.id };
  }
}

function encodeHeaderValue(value: string): string {
  if (/^[\x00-\x7F]*$/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

const OWNED_HEADERS = new Set([
  "from",
  "to",
  "cc",
  "bcc",
  "reply-to",
  "subject",
  "mime-version",
  "content-type",
  "content-transfer-encoding",
]);

export function extraHeaders(headers: Record<string, string> | undefined): Array<[string, string]> {
  return Object.entries(headers ?? {}).map(([name, value]) => {
    if (!/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(name)) throw new Error(`Invalid email header name: ${name}`);
    if (OWNED_HEADERS.has(name.toLowerCase())) throw new Error(`The transport sets ${name} itself`);
    if (/[\r\n]/.test(value)) throw new Error(`Email header ${name} has a line break in its value`);
    return [name, value];
  });
}

function addressHeader(value: string | string[]): string {
  const list = typeof value === "string" ? [value] : value;
  if (list.some((address) => /[\r\n]/.test(address))) throw new Error("Email address has a line break in it");
  return list.join(", ");
}

function base64Lines(content: Buffer): string {
  return content.toString("base64").replace(/.{1,76}/g, "$&\r\n").trimEnd();
}

function attachmentFileName(name: string): string {
  if (/[\r\n"]/.test(name)) throw new Error("Attachment file name has a quote or line break in it");
  return name;
}

export function buildRawMessage(email: OutgoingEmail): string {
  const stamp = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
  const boundary = `b_${stamp}`;
  const mixed = `m_${stamp}`;
  const attachments = email.attachments ?? [];
  const headers = [
    `From: ${email.from}`,
    `To: ${email.to}`,
    ...(email.cc?.length ? [`Cc: ${addressHeader(email.cc)}`] : []),
    ...(email.replyTo?.length ? [`Reply-To: ${addressHeader(email.replyTo)}`] : []),
    `Subject: ${encodeHeaderValue(email.subject)}`,
    ...extraHeaders(email.headers).map(([name, value]) => `${name}: ${encodeHeaderValue(value)}`),
    "MIME-Version: 1.0",
  ];

  const alternative = [
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(email.text, "utf8").toString("base64"),
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(email.html, "utf8").toString("base64"),
    `--${boundary}--`,
    "",
  ];

  const parts = attachments.length
    ? [
        `Content-Type: multipart/mixed; boundary="${mixed}"`,
        "",
        `--${mixed}`,
        `Content-Type: multipart/alternative; boundary="${boundary}"`,
        "",
        ...alternative,
        ...attachments.flatMap((a) => {
          const name = attachmentFileName(a.filename);
          return [
            `--${mixed}`,
            `Content-Type: ${name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "application/octet-stream"}; name="${name}"`,
            `Content-Disposition: attachment; filename="${name}"`,
            "Content-Transfer-Encoding: base64",
            "",
            base64Lines(a.content),
          ];
        }),
        `--${mixed}--`,
        "",
      ]
    : [`Content-Type: multipart/alternative; boundary="${boundary}"`, "", ...alternative];

  const mime = `${headers.join("\r\n")}\r\n${parts.join("\r\n")}`;
  return Buffer.from(mime, "utf8").toString("base64url");
}

let cachedTransport: EmailTransport | null = null;

export function getDefaultTransport(): EmailTransport {
  if (cachedTransport) return cachedTransport;
  cachedTransport = resolveTransport();
  return cachedTransport;
}

function resolveTransport(): EmailTransport {
  const provider = process.env.EMAIL_PROVIDER?.toLowerCase();

  const resendKey = process.env.RESEND_API_KEY;
  const gmailEmail = process.env.GMAIL_CLIENT_EMAIL;
  const gmailKey = process.env.GMAIL_PRIVATE_KEY;
  const gmailSender = process.env.GMAIL_SENDER;
  const gmailReady = Boolean(gmailEmail && gmailKey && gmailSender);

  if (provider === "console") return new ConsoleTransport();
  if (provider === "resend") {
    if (!resendKey) throw new Error("EMAIL_PROVIDER=resend but RESEND_API_KEY is not set");
    return new ResendTransport(resendKey);
  }
  if (provider === "gmail") {
    if (!gmailReady) {
      throw new Error(
        "EMAIL_PROVIDER=gmail but GMAIL_CLIENT_EMAIL / GMAIL_PRIVATE_KEY / GMAIL_SENDER are not all set"
      );
    }
    return new GmailTransport(gmailEmail!, gmailKey!, gmailSender!);
  }

  if (resendKey) return new ResendTransport(resendKey);
  if (gmailReady) return new GmailTransport(gmailEmail!, gmailKey!, gmailSender!);
  return new ConsoleTransport();
}

export function resetTransportCache(): void {
  cachedTransport = null;
}

export function getDefaultFromAddress(): string {
  return (
    process.env.EMAIL_FROM ??
    process.env.GMAIL_SENDER ??
    "mpillow <onboarding@resend.dev>"
  );
}
