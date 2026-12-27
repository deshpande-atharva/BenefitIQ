import { parseCostSharing, type CostSharing, type ParseResult } from '@benefitiq/domain';
import type { Row } from './csv.ts';

export const networks = [
  {
    code: 'IN_TIER_1',
    parser: 'inNetworkTier1',
    copay: 'CopayInnTier1',
    coinsurance: 'CoinsInnTier1',
  },
  {
    code: 'IN_TIER_2',
    parser: 'inNetworkTier2',
    copay: 'CopayInnTier2',
    coinsurance: 'CoinsInnTier2',
  },
  {
    code: 'OUT_OF_NETWORK',
    parser: 'outOfNetwork',
    copay: 'CopayOutofNet',
    coinsurance: 'CoinsOutofNet',
  },
] as const;

export type NetworkCode = (typeof networks)[number]['code'];

export interface CostSharingEntry {
  network: NetworkCode;
  copay: string;
  coinsurance: string;
  result: ParseResult<CostSharing>;
}

/** Interprets a covered benefit for each network. Tier 2 exists only when the plan is tiered. */
export function costSharingEntries(row: Row, tiered: boolean): CostSharingEntry[] {
  if (row.get('IsCovered') !== 'Covered') return [];
  return networks.flatMap((network) => {
    const copay = row.get(network.copay);
    const coinsurance = row.get(network.coinsurance);
    if (network.code === 'IN_TIER_2' && !tiered && copay === '' && coinsurance === '') return [];
    return [
      {
        network: network.code,
        copay,
        coinsurance,
        result: parseCostSharing(copay, coinsurance, network.parser),
      },
    ];
  });
}
