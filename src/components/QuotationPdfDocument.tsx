'use client';

import React from 'react';
import { Document, Page, StyleSheet, Text, View, pdf } from '@react-pdf/renderer';
import { calculateOrderTotalUsd, formatBdt, formatUsd } from '../lib/costingEngine';

export interface QuotationPdfPayload {
  organizationName: string;
  buyerName: string;
  styleNumber: string;
  styleName: string;
  season: string;
  orderQuantity: number;
  versionLabel: string;
  approvalStatus: string;
  fabricCost: number;
  trimsCost: number;
  cmCost: number;
  otherCost: number;
  fobPerPieceUsd: number;
  fobPerPieceBdt: number;
  netMarginPct: number;
  generatedAt: string;
  items: Array<{
    section: string;
    name: string;
    unit: string;
    consumption: string;
    costPerPc: string;
  }>;
}

const styles = StyleSheet.create({
  page: {
    padding: 32,
    fontSize: 10,
    fontFamily: 'Helvetica',
    color: '#0f172a',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#cbd5e1',
    paddingBottom: 12,
    marginBottom: 16,
  },
  title: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#1e1b4b',
  },
  subtitle: {
    fontSize: 9,
    color: '#475569',
    marginTop: 3,
  },
  metaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 16,
    backgroundColor: '#f8fafc',
    padding: 10,
    borderRadius: 4,
  },
  metaCol: {
    width: '50%',
    marginBottom: 6,
  },
  label: {
    fontSize: 8,
    color: '#64748b',
    textTransform: 'uppercase',
  },
  value: {
    fontSize: 10,
    fontWeight: 'bold',
    marginTop: 2,
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#0f172a',
    color: '#ffffff',
    paddingVertical: 6,
    paddingHorizontal: 8,
    fontSize: 9,
    fontWeight: 'bold',
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
    paddingVertical: 6,
    paddingHorizontal: 8,
    fontSize: 9,
  },
  colSection: { width: '16%' },
  colName: { width: '44%' },
  colUnit: { width: '12%' },
  colCons: { width: '14%', textAlign: 'right' },
  colCost: { width: '14%', textAlign: 'right' },
  summaryBox: {
    marginTop: 18,
    padding: 12,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 4,
    backgroundColor: '#eef2ff',
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  fobTotal: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#94a3b8',
    paddingTop: 6,
    marginTop: 6,
    fontSize: 11,
    fontWeight: 'bold',
  },
});

export function QuotationPdfDocument({ data }: { data: QuotationPdfPayload }) {
  const orderTotalUsd = calculateOrderTotalUsd(data.fobPerPieceUsd, data.orderQuantity);

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>{data.organizationName}</Text>
            <Text style={styles.subtitle}>Official Buyer FOB Costing Quotation</Text>
          </View>
          <View>
            <Text style={styles.value}>Style: {data.styleNumber}</Text>
            <Text style={styles.subtitle}>
              Version {data.versionLabel} ({data.approvalStatus.replaceAll('_', ' ')})
            </Text>
          </View>
        </View>

        <View style={styles.metaGrid}>
          <View style={styles.metaCol}>
            <Text style={styles.label}>Buyer</Text>
            <Text style={styles.value}>{data.buyerName}</Text>
          </View>
          <View style={styles.metaCol}>
            <Text style={styles.label}>Style Name</Text>
            <Text style={styles.value}>{data.styleName}</Text>
          </View>
          <View style={styles.metaCol}>
            <Text style={styles.label}>Season / Order Qty</Text>
            <Text style={styles.value}>
              {data.season} / {data.orderQuantity.toLocaleString()} pcs
            </Text>
          </View>
          <View style={styles.metaCol}>
            <Text style={styles.label}>Order Value / Generated</Text>
            <Text style={styles.value}>
              {formatUsd(orderTotalUsd)} ({data.generatedAt})
            </Text>
          </View>
        </View>

        <View style={styles.tableHeader}>
          <Text style={styles.colSection}>Section</Text>
          <Text style={styles.colName}>Item / Description</Text>
          <Text style={styles.colUnit}>Unit</Text>
          <Text style={styles.colCons}>Cons/pc</Text>
          <Text style={styles.colCost}>Cost/pc</Text>
        </View>

        {data.items.map((item, idx) => (
          <View key={`${item.name}-${idx}`} style={styles.tableRow}>
            <Text style={styles.colSection}>{item.section}</Text>
            <Text style={styles.colName}>{item.name}</Text>
            <Text style={styles.colUnit}>{item.unit}</Text>
            <Text style={styles.colCons}>{item.consumption}</Text>
            <Text style={styles.colCost}>{item.costPerPc}</Text>
          </View>
        ))}

        <View style={styles.summaryBox}>
          <View style={styles.summaryRow}>
            <Text>Fabric Cost / pc</Text>
            <Text>{formatUsd(data.fabricCost, 4)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text>Trims &amp; Packaging / pc</Text>
            <Text>{formatUsd(data.trimsCost, 4)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text>Cut &amp; Make (CM) / pc</Text>
            <Text>{formatUsd(data.cmCost, 4)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text>Wash / Print / Other / pc</Text>
            <Text>{formatUsd(data.otherCost, 4)}</Text>
          </View>
          <View style={styles.fobTotal}>
            <Text>Quoted FOB / pc (Net Margin {data.netMarginPct.toFixed(2)}%)</Text>
            <Text>
              {formatUsd(data.fobPerPieceUsd)} ({formatBdt(data.fobPerPieceBdt)})
            </Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}

export async function generateQuotationPdfBlob(data: QuotationPdfPayload): Promise<Blob> {
  return pdf(<QuotationPdfDocument data={data} />).toBlob();
}
