import { writeFileSync } from 'node:fs';
import { exampleFile } from './affordability.ts';

writeFileSync(new URL('affordability-2027.json', import.meta.url), exampleFile());
