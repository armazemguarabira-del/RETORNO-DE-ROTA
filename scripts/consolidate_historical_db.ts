import fs from 'fs';
import path from 'path';
import { mergeHistoricalDbDatasets } from '../src/utils/retroactiveRecovery.js';

const dbPath = path.resolve('database.json');
const backupPath = path.resolve('public', 'database_backup.json');
const retroPath = path.resolve('public', 'audits_retroativos_import.json');

const primaryRaw = fs.existsSync(dbPath) ? JSON.parse(fs.readFileSync(dbPath, 'utf-8')) : {};
const backupRaw = fs.existsSync(backupPath) ? JSON.parse(fs.readFileSync(backupPath, 'utf-8')) : null;
const retroRaw = fs.existsSync(retroPath) ? JSON.parse(fs.readFileSync(retroPath, 'utf-8')) : null;

const { db, stats } = mergeHistoricalDbDatasets(primaryRaw, backupRaw, retroRaw);

fs.writeFileSync(dbPath, JSON.stringify(db, null, 2), 'utf-8');
console.log('[Consolidation Complete]', JSON.stringify(stats, null, 2));
