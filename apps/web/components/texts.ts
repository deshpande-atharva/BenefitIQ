import type { PremiumBasis } from '@benefitiq/rules';

export const basisTexts: Readonly<Record<PremiumBasis, string>> = {
  AFTER_ALLOWANCE: 'Premiums are what you pay after the ICHRA allowance.',
  WITHOUT_ALLOWANCE:
    'You opted out, so premiums include no allowance. The offer counts as affordable for you, so no premium tax credit applies either.',
  WITHOUT_ALLOWANCE_BEFORE_ANY_TAX_CREDIT:
    'You opted out, so premiums include no allowance. A premium tax credit could apply. Its amount is not estimated, so these totals leave it out and could be too high.',
};
