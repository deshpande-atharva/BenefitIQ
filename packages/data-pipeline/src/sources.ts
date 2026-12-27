export const planYear = 2027;
export const landingPage = 'https://www.cms.gov/marketplace/resources/data/public-use-files';
export const userAgent = 'benefitiq-data-pipeline/0.1';

/** Annual limit on cost sharing in cents; the source is listed in docs/DOMAIN_RESEARCH.md. */
export const statutoryMoopCents = { individual: 1_200_000n, family: 2_400_000n };

export const sourceFiles = {
  planAttributes: {
    label: 'Plan Attributes PUF',
    slug: 'plan-attributes',
    csv: 'Plan_Attributes_PUF.csv',
  },
  rates: { label: 'Rate PUF', slug: 'rate', csv: 'Rate_PUF.csv' },
  benefits: {
    label: 'Benefits and Cost Sharing PUF',
    slug: 'benefits-and-cost-sharing',
    csv: 'Benefits_Cost_Sharing_PUF.csv',
  },
  serviceAreas: { label: 'Service Area PUF', slug: 'service-area', csv: 'Service_Area_PUF.csv' },
  businessRules: {
    label: 'Business Rules PUF',
    slug: 'business-rules',
    csv: 'Business_Rules_PUF.csv',
  },
} as const;

export type SourceName = keyof typeof sourceFiles;
export const sourceNames = Object.keys(sourceFiles) as SourceName[];

export const sourceUrl = (name: SourceName): string =>
  `https://download.cms.gov/marketplace-puf/${String(planYear)}/${sourceFiles[name].slug}-puf.zip`;
