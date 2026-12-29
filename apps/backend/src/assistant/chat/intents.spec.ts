import { applySearchRules } from '../search/search-reading';
import { readBankQuestion } from '../bank/bank-reading';
import { readReconciliation } from '../recon/recon-reading';
import { GLOSSARY } from './glossary';
import { readWithRules } from './interpreter/rule-interpreter';
import {
  INTENTS,
  intentSpecs,
  isOffered,
  parseIntent,
  QUICK_QUESTIONS,
  SUPPORTED_QUESTIONS,
  TERMS,
} from './intents';

describe('intents', () => {
  it('accepts an offered intent with fitting parameters', () => {
    expect(parseIntent('explain_term', { term: 'match_rate' })).toEqual({
      name: 'explain_term',
      params: { term: 'match_rate' },
    });
    expect(parseIntent('show_help', {})).toEqual({
      name: 'show_help',
      params: {},
    });
  });

  it('refuses an intent that was never offered, however it is spelled', () => {
    for (const name of ['delete_invoice', 'record_payment', 'SHOW_HELP', '']) {
      expect(isOffered(name)).toBe(false);
      expect(parseIntent(name, {})).toBeNull();
    }
  });

  it('refuses parameters that do not fit, including extra ones', () => {
    expect(parseIntent('explain_term', { term: 'secret' })).toBeNull();
    expect(parseIntent('explain_term', {})).toBeNull();
    expect(parseIntent('show_help', { invoiceId: 'x' })).toBeNull();
  });

  it('has a definition for every term and a spec for every intent', () => {
    for (const term of TERMS) expect(GLOSSARY[term].definition).not.toBe('');
    expect(intentSpecs().map((spec) => spec.name)).toEqual(
      INTENTS.map((intent) => intent.name),
    );
  });

  it('suggests only questions the rules understand', () => {
    for (const question of SUPPORTED_QUESTIONS) {
      const read = readWithRules(question);
      expect(
        (
          readReconciliation(question, read) ??
          readBankQuestion(question, read, undefined) ??
          applySearchRules(question, read, undefined)
        ).kind,
      ).toBe('intent');
    }
    expect(SUPPORTED_QUESTIONS).toEqual(
      expect.arrayContaining([...QUICK_QUESTIONS]),
    );
  });
});
