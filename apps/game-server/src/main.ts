import { startServer } from './server.ts';

const port = Number(process.env.PORT || 2567);
await startServer(port);
console.log(`game server on ${port}`);
