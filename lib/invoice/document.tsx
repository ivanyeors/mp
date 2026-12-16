import { Document, Font, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import { BRAND, LIGHT } from "@/lib/email/theme";
import { money as formatMoney } from "@/lib/email/format";
import type { Invoice } from "./model";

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
const TINT = "#eef3fa";

const s = StyleSheet.create({
  page: { fontSize: 9.5, color: LIGHT.fg, paddingTop: 40, paddingBottom: 56, paddingHorizontal: 44 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  wordmark: { fontFamily: "Helvetica-Bold", fontSize: 24, color: NAVY, letterSpacing: -0.5 },
  legal: { fontSize: 8.5, color: LIGHT.mutedFg, marginTop: 3 },
  title: { fontFamily: "Helvetica-Bold", fontSize: 20, textAlign: "right" },
  muted: { color: LIGHT.mutedFg },
  meta: { flexDirection: "row", marginTop: 28, backgroundColor: TINT, borderRadius: 8, padding: 12 },
  metaCol: { flex: 1 },
  label: { fontSize: 7.5, fontFamily: "Helvetica-Bold", color: NAVY, letterSpacing: 1, textTransform: "uppercase", marginBottom: 4 },
  table: { marginTop: 24 },
  headRow: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: LIGHT.fg, paddingBottom: 5 },
  row: { flexDirection: "row", borderBottomWidth: 0.75, borderBottomColor: LIGHT.border, paddingVertical: 7 },
  item: { flex: 1, paddingRight: 8 },
  qty: { width: 40, textAlign: "right" },
  price: { width: 80, textAlign: "right" },
  totals: { marginTop: 12, marginLeft: "auto", width: 240 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  grand: { flexDirection: "row", justifyContent: "space-between", marginTop: 4, paddingTop: 7, borderTopWidth: 1, borderTopColor: LIGHT.fg },
  grandText: { fontFamily: "Helvetica-Bold", fontSize: 12 },
  paid: { marginTop: 28, borderWidth: 1, borderColor: NAVY, borderRadius: 8, padding: 12 },
  footer: { position: "absolute", left: 44, right: 44, bottom: 28, flexDirection: "row", justifyContent: "space-between", fontSize: 7.5, color: LIGHT.mutedFg },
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

export function invoiceDocument(invoice: Invoice, chineseFont: string | null) {
  const cjk = chineseFont ? chineseFamily(chineseFont) : null;
  const family = (base: string) => (cjk ? [base, cjk] : base);
  const page = [s.page, { fontFamily: family("Helvetica") }];
  const strong = { fontFamily: family("Helvetica-Bold") };
  const money = (n: number) => formatMoney(n, invoice.currency);
  const less = (n: number) => `- ${money(n)}`;
  return (
    <Document title={`Invoice ${invoice.number}`} author={BRAND.name}>
      <Page size="A4" style={page}>
        <View style={s.header}>
          <View>
            {/* ponytail: a Helvetica wordmark, not the logo PNG; Chinese in one regular weight, subset to GB2312 and Big5 level 1 (about 10,000 characters, 2.2 MB), so a rarer character prints blank. Upgrade: a fuller subset or a bold weight traced in lib/invoice/font.ts like this one, and the logo drawn as an Image. */}
            <Text style={s.wordmark}>{BRAND.name}</Text>
            <Text style={s.legal}>{BRAND.legalName}</Text>
            <Text style={s.legal}>mpillow.com</Text>
          </View>
          <Text style={s.title}>Invoice</Text>
        </View>

        <View style={s.meta}>
          <View style={s.metaCol}>
            <Text style={s.label}>Billed to</Text>
            {invoice.customerName ? <Text style={strong}>{invoice.customerName}</Text> : null}
            <Text>{invoice.customerEmail}</Text>
          </View>
          <View style={s.metaCol}>
            <Text style={s.label}>Invoice number</Text>
            <Text>{invoice.number}</Text>
          </View>
          <View style={s.metaCol}>
            <Text style={s.label}>Date</Text>
            <Text>{day(invoice.issuedOn)}</Text>
          </View>
        </View>

        <View style={s.table}>
          <View style={s.headRow}>
            <Text style={[s.item, strong]}>Item</Text>
            <Text style={[s.qty, strong]}>Qty</Text>
            <Text style={[s.price, strong]}>Unit price</Text>
            <Text style={[s.price, strong]}>Amount</Text>
          </View>
          {invoice.lines.map((line, i) => (
            <View key={i} style={s.row} wrap={false}>
              <View style={s.item}>
                <Text>{line.title}</Text>
                {line.detail ? <Text style={[s.muted, { fontSize: 8.5, marginTop: 2 }]}>{line.detail}</Text> : null}
              </View>
              <Text style={s.qty}>{line.quantity}</Text>
              <Text style={s.price}>{money(line.unitPrice)}</Text>
              <Text style={s.price}>{money(line.total)}</Text>
            </View>
          ))}
        </View>

        <View style={s.totals} wrap={false}>
          <TotalRow label="Subtotal" value={money(invoice.subtotal)} />
          <TotalRow label="Shipping" value={invoice.shipping > 0 ? money(invoice.shipping) : "Free"} />
          {invoice.discount ? (
            <TotalRow
              label={invoice.discount.code ? `Discount (${invoice.discount.code})` : "Discount"}
              value={less(invoice.discount.amount)}
            />
          ) : null}
          {invoice.points ? (
            <TotalRow label={`Points used (${invoice.points.count.toLocaleString("en-SG")})`} value={less(invoice.points.amount)} />
          ) : null}
          {invoice.tax > 0 ? <TotalRow label="Tax" value={money(invoice.tax)} /> : null}
          <View style={s.grand}>
            <Text style={s.grandText}>Total</Text>
            <Text style={s.grandText}>{money(invoice.total)}</Text>
          </View>
          {invoice.refund ? (
            <>
              <TotalRow label={invoice.refund.full ? "Refunded in full" : "Refunded"} value={less(invoice.refund.amount)} />
              <TotalRow label="Balance after refund" value={money(invoice.refund.balance)} />
            </>
          ) : null}
        </View>

        <View style={s.paid} wrap={false}>
          <Text style={s.label}>Paid</Text>
          <Text>
            {invoice.paidHow}, {dayAndTime(invoice.paidAt)}
          </Text>
        </View>

        <View style={s.footer} fixed>
          <Text>
            {BRAND.legalName} · {BRAND.name}
          </Text>
          <Text render={({ pageNumber, totalPages }) => `Invoice ${invoice.number} · Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
