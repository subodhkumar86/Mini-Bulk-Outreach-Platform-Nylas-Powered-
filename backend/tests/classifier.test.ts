import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { classifyReplyRuleBased } from '../src/services/classifierService.js';
import { parseProspectsCsv } from '../src/services/csvService.js';
import { renderTemplate } from '../src/services/templateService.js';

describe('Reply Classifier & Helpers', () => {
  it('classifies all samples from task_assets/sample_classify_replies.json', () => {
    const filePath = path.resolve(process.cwd(), '../task_assets/sample_classify_replies.json');
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
      samples: Array<{ text: string; expected: string }>;
    };

    for (const sample of raw.samples) {
      expect(classifyReplyRuleBased(sample.text)).toBe(sample.expected);
    }
  });

  it('renders template variables cleanly', () => {
    const out = renderTemplate('Hi {{firstName}}, quick idea for {{company}} ({{title}})', {
      firstName: 'Aisha',
      company: 'Northwind Labs',
      title: 'Head of Growth',
    });
    expect(out).toBe('Hi Aisha, quick idea for Northwind Labs (Head of Growth)');
  });

  it('parses CSV, flags invalid rows, and deduplicates emails', () => {
    const csv = [
      'firstName,lastName,email,company,title',
      'Aisha,Khan,aisha@example.com,Northwind,Head of Growth',
      'Aisha,Khan,AISHA@example.com,Northwind,Head of Growth',
      'Bad,Row,not-an-email,Acme,CEO',
      'Rohan,Mehta,rohan@example.com,BrightForge,Founder',
    ].join('\n');

    const result = parseProspectsCsv(csv);
    expect(result.validRows).toHaveLength(2);
    expect(result.duplicateInCsv).toEqual(['aisha@example.com']);
    expect(result.invalidRows).toHaveLength(1);
    expect(result.invalidRows[0].email).toBe('not-an-email');
  });
});
