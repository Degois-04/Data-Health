import { WorkbookSource } from '../types/data';
import { computeSha256Hex } from './formulaSafety';

const SALES_HEADERS = [
  'Order ID',
  'Order Date',
  'Customer Name',
  'Email',
  'Phone',
  'Account Code',
  'Region',
  'Product Category',
  'Units',
  'Unit Price',
  'Discount %',
  'Revenue',
];

const SALES_ROWS: string[][] = [
  ['00101', '2026-01-04', '  claire dupont ', 'claire.dupont@nordicmail.example', '0044 7700 900123', '00841', 'Europe', 'analytics', '12', '$140.00', '5', '1596'],
  ['00102', '01/07/2026', 'Mateo Silva', 'mateo.silva@atlasmail.example', '+34 612 345 678', '00842', 'europe', 'Analytics', '8', '140', '0', '1120'],
  ['00103', '2026-01-12', 'Hana Sato', 'hana.sato@pacificmail.example', '080-1234-5678', '00843', 'APAC', 'Automation', '20', '$95.00', '10', '1710'],
  ['00104', '2026-01-15', 'Liam O’Connor', 'liam.oconnor@brokenemail', '07700900456', '00844', 'North America', 'Reporting', '-3', '$120.00', '0', '-360'],
  ['00104', '2026-01-15', 'Liam O’Connor', 'liam.oconnor@brokenemail', '07700900456', '00844', 'North America', 'Reporting', '-3', '$120.00', '0', '-360'],
  ['00105', '2026-01-21', 'Amara Okafor', 'amara.okafor@meridian.example', '00234 801 2345', '00845', 'EMEA', 'Support', '15', 'EUR 80.00', '5', '1140'],
  ['00106', '2026-02-02', 'Sofia Lindqvist', 'sofia.l@nordicmail.example', '070-555-0192', '00846', 'Europe', 'Analytics', 'N/A', '$140.00', '0', '#DIV/0!'],
  ['00108', '2026-02-09', 'Café München GmbH', 'ops@cafemuenchen.example', '+49 89 123456', '00848', 'EUR ', 'Automation', '25', '$95.00', '8', '2185'],
  ['00109', '2026-02-31', 'David Kim', 'david.kim@seoulops.example', '010-555-1234', '00849', 'APAC', 'reporting', '14', '$120.00', '5', '1596'],
  ['00110', '2026-02-18', 'Noah Alvarez', 'noah@riverdata.example', '0412 345 678', '00850', 'North America', 'Analytics', '11', '$140.00', '-', '1540'],
  ['00111', '2026-02-24', 'Priya Patel', 'priya.patel@indigodata.example', '+91 98201 12345', '00851', 'APAC', 'analytics', '18', '$140.00', '10', '2268'],
  ['00112', '2026-03-03', 'Lucas Meyer', 'lucas@meyerbi.example', '0041 44 555 0100', '00852', 'Europe', 'Support', '9', '$80.00', '0', '720'],
  ['', '', '', '', '', '', '', '', '', '', '', ''],
  ['00113', '2026-03-08', 'Elena Rostova  ', 'elena@volgaops.example', '123', '00853', 'EMEA', 'Automation', '16', '$95.00', '0', '1520'],
  ['00114', '2026-03-14', 'Owen Brooks', 'owen.brooks@oakridge.example', '07700 900777', '00854', 'North America', 'Analytics', '140', '$140.00', '12', '17248'],
  ['00115', '2026-03-19', 'São Paulo Logistics', 'billing@splog.example', '+55 11 91234-5678', '00855', 'LATAM', 'Reporting', '22', '$120.00', '5', '2508'],
  ['00116', '2026-03-27', 'Mina Chen', 'mina.chen@baytech.example', '0411 222 333', '00856', 'North America', 'Analytics', '10', '$140.00', '0', '1400'],
  ['00116', '2026-03-28', 'Mina Chen (Revised)', 'mina.chen@baytech.example', '0411 222 333', '00856', 'North America', 'Analytics', '12', '$140.00', '0', '1680'],
  ['00117', '2026-04-02', 'Tariq Hassan', 'tariq@crescent.example', '+971 50 555 0144', '00857', 'EMEA', 'Support', '19', '$80.00', '0', '1520'],
  ['00118', '2026-04-10', 'Emma Johansson', 'emma@fjordlabs.example', '070-111-2233', '00858', 'Europe', 'Automation', '13', '$95.00', 'null', '1235'],
  ['00119', '2026-04-16', '<script>alert(1)</script>', 'safe.test@example.com', '07700 900888', '00859', 'North America', 'Reporting', '7', '$120.00', '0', '840'],
  ['00120', '2026-04-22', '=SUM(1,2) Test Entry', 'audit@sheetclear.example', '07700 900999', '00860', 'Europe', 'Analytics', '14', '$140.00', '5', '1862'],
  ['00121', '2026-04-28', 'Grace Osei', 'grace.osei@accradata.example', '+233 24 555 0189', '00861', 'EMEA', 'Reporting', '24', '$120.00', '0', '2880'],
  ['00122', '2026-05-04', 'Freya Novak', 'freya.novak@danube.example', '+43 1 555 0123', '00862', 'Europe', 'Analytics', '17', '$140.00', '5', '2261'],
];

const INVENTORY_HEADERS = ['SKU', 'Warehouse', 'On Hand', 'Reorder Level', 'Unit Cost', 'Last Audit'];
const INVENTORY_ROWS: string[][] = [
  ['0091-A', 'Dublin', '420', '100', '24.50', '2026-04-01'],
  ['0092-B', 'Munich', '85', '120', '31.00', '2026-04-02'],
  ['0093-C', 'Toronto', 'N/A', '90', '18.75', '2026-04-03'],
  ['0094-D', 'Singapore', '310', '80', '29.40', '2026-04-04'],
  ['0095-E', 'São Paulo', '195', '110', '22.10', '2026-04-05'],
];

export async function createMessySampleWorkbook(): Promise<WorkbookSource> {
  const csvSample = [SALES_HEADERS.join(','), ...SALES_ROWS.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(','))].join('\n');
  const encoder = new TextEncoder();
  const bytes = encoder.encode(csvSample);
  const sha256 = await computeSha256Hex(bytes);

  return {
    fileName: 'Q1_Q2_Regional_Sales_Messy_Sample.xlsx',
    fileSizeBytes: bytes.byteLength,
    sha256,
    uploadedAt: new Date().toISOString(),
    selectedSheetIndex: 0,
    headerRowIndex: 0,
    sheets: [
      {
        name: 'Sales Orders',
        rawRows: [SALES_HEADERS, ...SALES_ROWS],
      },
      {
        name: 'Warehouse Stock',
        rawRows: [INVENTORY_HEADERS, ...INVENTORY_ROWS],
      },
    ],
  };
}
