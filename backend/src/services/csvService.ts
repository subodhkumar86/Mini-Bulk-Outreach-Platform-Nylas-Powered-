import { parse } from 'csv-parse/sync';

export interface ParsedProspectRow {
  firstName: string;
  lastName: string;
  email: string;
  company: string;
  title: string;
}

export interface CsvInvalidRow {
  rowNumber: number;
  email?: string;
  reason: string;
}

export interface CsvParseResult {
  validRows: ParsedProspectRow[];
  invalidRows: CsvInvalidRow[];
  duplicateInCsv: string[];
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseProspectsCsv(csvContent: string): CsvParseResult {
  const records = parse(csvContent, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    bom: true,
  }) as Record<string, string>[];

  const validRows: ParsedProspectRow[] = [];
  const invalidRows: CsvInvalidRow[] = [];
  const duplicateInCsv: string[] = [];
  const seenEmails = new Set<string>();

  records.forEach((row, index) => {
    const rowNumber = index + 2; // 1-indexed + header
    const email = (row.email || row.Email || '').trim().toLowerCase();
    const firstName = (row.firstName || row.first_name || row.FirstName || '').trim();
    const lastName = (row.lastName || row.last_name || row.LastName || '').trim();
    const company = (row.company || row.Company || '').trim();
    const title = (row.title || row.Title || '').trim();

    if (!email) {
      invalidRows.push({ rowNumber, reason: 'Missing required email' });
      return;
    }

    if (!EMAIL_REGEX.test(email)) {
      invalidRows.push({ rowNumber, email, reason: 'Invalid email format' });
      return;
    }

    if (seenEmails.has(email)) {
      duplicateInCsv.push(email);
      return;
    }

    seenEmails.add(email);
    validRows.push({
      firstName,
      lastName,
      email,
      company,
      title,
    });
  });

  return { validRows, invalidRows, duplicateInCsv };
}
