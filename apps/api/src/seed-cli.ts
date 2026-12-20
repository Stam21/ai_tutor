import { createDb } from './db';
import { seedCurriculum } from './curriculum/seed';
import { backfillSearchText } from './content/exercises';
import { seedDevContent } from './content/seed';
import { importBank } from './content/bank';

// IMPORT_BANK=1 loads the original exercise bank (seed/bank) as `review` items; publishing stays in the CMS review panel.
// SEED_PRACTICE_CONTENT=1 also seeds the published sample exercises (one per answer type) for a staging smoke run.
createDb()
  .then(async (db) => {
    await seedCurriculum(db);
    await backfillSearchText(db);
    if (process.env.SEED_PRACTICE_CONTENT === '1') await seedDevContent(db);
    if (process.env.IMPORT_BANK === '1') console.log('bank import', await importBank(db));
  })
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
