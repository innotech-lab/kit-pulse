import { databaseFile, loadEnv, migrate, openDb } from '../../../db/lib.ts';
import { createApp } from './app.ts';
import { loadConfig } from './core/config.ts';
loadEnv();
const config = loadConfig();
const db = openDb(databaseFile());
migrate(db);
const ctx = { db, config, now: () => new Date() };
(await createApp(ctx)).listen(config.port, config.host, () => console.log(`API prete : http://${config.host}:${config.port}`));
