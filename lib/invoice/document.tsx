import { Document, Font, Image as PdfImage, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { BRAND, LIGHT } from "@/lib/email/theme";
import { money as formatMoney } from "@/lib/email/format";
import type { Invoice, InvoiceLine } from "./model";

export type InvoiceAssets = { chineseFont: string | null; logo: string | null };

const registered = new Map<string, string>();

function chineseFamily(file: string): string {
  const known = registered.get(file);
  if (known) return known;
  const family = `Noto Sans SC ${registered.size + 1}`;
  Font.register({ family, src: file });
  registered.set(file, family);
  return family;
}

const NAVY = "#1d3f75";
const TINT = "#f3f6fb";
const LOGO_SIZE = 64;

const s = StyleSheet.create({
  page: { fontSize: 9.5, color: LIGHT.fg, paddingTop: 48, paddingBottom: 72, paddingHorizontal: 52 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  logo: { width: LOGO_SIZE, height: LOGO_SIZE * (474 / 480) },
  wordmark: { fontFamily: "Helvetica-Bold", fontSize: 26, color: NAVY, letterSpacing: -0.5 },
  heading: { alignItems: "flex-end" },
  title: { fontFamily: "Helvetica-Bold", fontSize: 26, color: NAVY, letterSpacing: -0.5, marginBottom: 10 },
  headingRow: { flexDirection: "row", marginTop: 2 },
  headingLabel: { color: LIGHT.mutedFg, width: 70, textAlign: "right", marginRight: 10 },
  headingValue: { minWidth: 110, textAlign: "right" },
  muted: { color: LIGHT.mutedFg },
  meta: { flexDirection: "row", marginTop: 32, backgroundColor: TINT, borderRadius: 10, paddingVertical: 14, paddingHorizontal: 16 },
  metaCol: { flex: 1, paddingRight: 12 },
  label: { fontSize: 7, fontFamily: "Helvetica-Bold", color: NAVY, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 5 },
  table: { marginTop: 30 },
  headRow: { flexDirection: "row", borderBottomWidth: 0.75, borderBottomColor: LIGHT.mutedFg, paddingBottom: 6, marginBottom: 2 },
  headCell: { fontSize: 7, fontFamily: "Helvetica-Bold", color: LIGHT.mutedFg, letterSpacing: 1.2, textTransform: "uppercase" },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: LIGHT.border, paddingVertical: 8 },
  item: { flex: 1, paddingRight: 12 },
  detail: { color: LIGHT.mutedFg, fontSize: 8.5, marginTop: 2 },
  qty: { width: 36, textAlign: "right" },
  price: { width: 86, textAlign: "right" },
  totals: { marginTop: 18, marginLeft: "auto", width: 250 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  grand: { flexDirection: "row", justifyContent: "space-between", marginTop: 6, paddingTop: 8, paddingBottom: 4, borderTopWidth: 1, borderTopColor: NAVY },
  grandText: { fontFamily: "Helvetica-Bold", fontSize: 13, color: NAVY },
  refund: { marginTop: 6, paddingTop: 4, borderTopWidth: 0.5, borderTopColor: LIGHT.border },
  footer: {
    position: "absolute",
    left: 52,
    right: 52,
    bottom: 32,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 8,
    borderTopWidth: 0.5,
    borderTopColor: LIGHT.border,
    fontSize: 7.5,
    color: LIGHT.mutedFg,
  },
});

const SG = "Asia/Singapore";
const day = (iso: string) => new Intl.DateTimeFormat("en-SG", { timeZone: SG, day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
const dayAndTime = (iso: string) =>
  new Intl.DateTimeFormat("en-SG", { timeZone: SG, day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" }).format(
    new Date(iso),
  );

function TotalRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.totalRow}>
      <Text style={s.muted}>{label}</Text>
      <Text>{value}</Text>
    </View>
  );
}

function LineRow({ line, money }: { line: InvoiceLine; money: (n: number) => string }) {
  return (
    <View style={s.row} wrap={false}>
      <View style={s.item}>
        <Text>{line.title}</Text>
        {line.detail ? <Text style={s.detail}>{line.detail}</Text> : null}
        {line.discount > 0 ? <Text style={s.detail}>{`Discount - ${money(line.discount)}`}</Text> : null}
      </View>
      <Text style={s.qty}>{line.quantity}</Text>
      <Text style={s.price}>{money(line.unitPrice)}</Text>
      <Text style={s.price}>{money(line.total)}</Text>
    </View>
  );
}

function HeadingRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.headingRow}>
      <Text style={s.headingLabel}>{label}</Text>
      <Text style={s.headingValue}>{value}</Text>
    </View>
  );
}

export function invoiceDocument(invoice: Invoice, assets: InvoiceAssets) {
  const cjk = assets.chineseFont ? chineseFamily(assets.chineseFont) : null;
  const family = (base: string) => (cjk ? [base, cjk] : base);
  const page = [s.page, { fontFamily: family("Helvetica") }];
  const strong = { fontFamily: family("Helvetica-Bold") };
  const money = (n: number) => formatMoney(n, invoice.currency);
  const less = (n: number) => `- ${money(n)}`;
  const lastLine = invoice.lines.at(-1);
  return (
    <Document title={`Invoice ${invoice.number}`} author={BRAND.name}>
      <Page size="A4" style={page}>
        <View style={s.header}>
          {/* ponytail: Chinese in one regular weight, subset to GB2312 and Big5 level 1 (about 9,900 characters, 2.2 MB), so a rarer character prints blank. Upgrade: a fuller subset or a bold weight traced in lib/invoice/font.ts like this one. */}
          {assets.logo ? <PdfImage src={assets.logo} style={s.logo} /> : <Text style={s.wordmark}>{BRAND.name}</Text>}
          <View style={s.heading}>
            <Text style={s.title}>Invoice</Text>
            <HeadingRow label="Invoice no." value={invoice.number} />
            <HeadingRow label="Date" value={day(invoice.issuedOn)} />
          </View>
        </View>

        <View style={s.meta}>
          <View style={s.metaCol}>
            <Text style={s.label}>Billed to</Text>
            {invoice.customerName ? <Text style={strong}>{invoice.customerName}</Text> : null}
            <Text>{invoice.customerEmail}</Text>
          </View>
          <View style={s.metaCol}>
            <Text style={s.label}>Paid</Text>
            <Text>{invoice.paidHow}</Text>
            <Text style={s.muted}>{dayAndTime(invoice.paidAt)}</Text>
          </View>
        </View>

        <View style={s.table}>
          <View style={s.headRow} fixed>
            <Text style={[s.item, s.headCell]}>Item</Text>
            <Text style={[s.qty, s.headCell]}>Qty</Text>
            <Text style={[s.price, s.headCell]}>Unit price</Text>
            <Text style={[s.price, s.headCell]}>Amount</Text>
          </View>
          {invoice.lines.slice(0, -1).map((line, i) => (
            <LineRow key={i} line={line} money={money} />
          ))}
          <View wrap={false}>
          {lastLine ? <LineRow line={lastLine} money={money} /> : null}
          <View style={s.totals}>
          <TotalRow label="Subtotal" value={money(invoice.subtotal)} />
          {invoice.lineDiscount ? <TotalRow label="Item discounts" value={less(invoice.lineDiscount)} /> : null}
          {invoice.discount ? (
            <TotalRow
              label={invoice.discount.code ? `Discount (${invoice.discount.code})` : "Discount"}
              value={less(invoice.discount.amount)}
            />
          ) : null}
          {invoice.points ? (
            <TotalRow label={`Points used (${invoice.points.count.toLocaleString("en-SG")})`} value={less(invoice.points.amount)} />
          ) : null}
          <TotalRow label="Shipping" value={invoice.shipping > 0 ? money(invoice.shipping) : "Free"} />
          {invoice.tax > 0 ? <TotalRow label="Tax" value={money(invoice.tax)} /> : null}
          <View style={s.grand}>
            <Text style={s.grandText}>Total</Text>
            <Text style={s.grandText}>{money(invoice.total)}</Text>
          </View>
          {invoice.refund ? (
            <View style={s.refund}>
              <TotalRow label={invoice.refund.full ? "Refunded in full" : "Refunded"} value={less(invoice.refund.amount)} />
              <TotalRow label="Balance after refund" value={money(invoice.refund.balance)} />
            </View>
          ) : null}
          </View>
          </View>
        </View>

        <View style={s.footer} fixed>
          <Text>
            {BRAND.name} · {BRAND.legalName} · mpillow.com
          </Text>
          <Text render={({ pageNumber, totalPages }) => `Invoice ${invoice.number} · Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
