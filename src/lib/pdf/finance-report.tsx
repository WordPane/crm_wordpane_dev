import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";

import { formatCurrency } from "@/lib/utils/format";
import type { FinanceReport } from "@/lib/queries/finance-report";
import { financeReportSections, monthLabel } from "@/lib/reports/finance-export";

const styles = StyleSheet.create({
  page: { backgroundColor: "#ffffff", paddingTop: 38, paddingBottom: 38, paddingHorizontal: 40, fontSize: 9, fontFamily: "Helvetica", color: "#172e38" },
  heading: { fontSize: 23, fontFamily: "Helvetica-Bold", color: "#154635", marginBottom: 4 },
  period: { fontSize: 10, color: "#48615b", marginBottom: 12 },
  section: { fontSize: 13, marginTop: 14, marginBottom: 5, fontFamily: "Helvetica-Bold" },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: "#dce6e0", paddingVertical: 4, paddingHorizontal: 6 },
  header: { backgroundColor: "#e8f1eb", fontFamily: "Helvetica-Bold" },
  first: { flexGrow: 2, flexBasis: 0, paddingRight: 8 },
  amount: { flexGrow: 1, flexBasis: 0, textAlign: "right" },
  footer: { position: "absolute", bottom: 18, right: 40, fontSize: 8, color: "#48615b" },
});

export function renderFinanceReport(report: FinanceReport) {
  const period = `${monthLabel(report.months[0].key)} a ${monthLabel(report.months[report.months.length - 1].key)}`;
  return renderToBuffer(
    <Document title={`Relatório financeiro · ${period}`}>
      <Page size="A4" style={styles.page}>
        <Text style={styles.heading}>Relatório financeiro</Text>
        <Text style={styles.period}>{period}</Text>
        {financeReportSections(report).map((section) => (
          <View key={section.title}>
            <Text style={styles.section} minPresenceAhead={34}>{section.title}</Text>
            <View style={[styles.row, styles.header]} minPresenceAhead={15}>
              {section.headers.map((label, i) => <Text key={label} style={i ? styles.amount : styles.first}>{label}</Text>)}
            </View>
            {section.rows.length === 0 && <Text style={styles.row}>Sem lançamentos no período.</Text>}
            {section.rows.map((cells, index) => (
              <View key={index} style={styles.row} wrap={false}>
                {cells.map((value, i) => <Text key={i} style={i ? styles.amount : styles.first}>
                    {typeof value === "number" ? formatCurrency(value) : value}
                  </Text>)}
              </View>
            ))}
          </View>
        ))}
        <Text fixed style={styles.footer} render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
      </Page>
    </Document>,
  );
}
