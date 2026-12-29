// Imported before AppModule: the environment is validated at import time.
process.env.INVESTIGATOR_DEDUCTION_RULES = JSON.stringify([
  { name: 'TDS 2%', type: 'PERCENT', percent: '2', appliesTo: 'BEFORE_TAX' },
]);
