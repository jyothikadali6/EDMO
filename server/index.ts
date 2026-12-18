import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from './app';
import { CampaignStore } from './store';

const databasePath = process.env.DB_PATH || './data/edmo.sqlite';
if (databasePath !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(databasePath)), { recursive: true });
const store = new CampaignStore(databasePath);
const app = createApp(store);
const port = Number(process.env.PORT || 3001);
app.listen(port, '0.0.0.0', () => console.log(`EDMO 360 planner listening on ${port}`));
