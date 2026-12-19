import { createDb } from './db';
import { seedCurriculum } from './curriculum/seed';

createDb()
  .then(seedCurriculum)
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
