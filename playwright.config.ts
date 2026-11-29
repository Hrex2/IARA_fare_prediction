import {defineConfig} from '@playwright/test';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
const port=Number(process.env.IARA_TEST_PORT??8125);
const baseURL='http://127.0.0.1:'+port;
export default defineConfig({
  testDir:'tests',testMatch:'*.spec.ts',timeout:90000,expect:{timeout:15000},use:{baseURL},
  webServer:{
    command:'python -m backend.observations migrate && python -m uvicorn backend.main:app --host 127.0.0.1 --port '+port,
    env:{IARA_OBSERVATIONS_DB:join(tmpdir(),'iara-browser-'+randomUUID()+'.sqlite3'),IARA_WATCH_NOW:'2026-11-28T08:00:00+05:30'},
    url:baseURL+'/api/config',timeout:120000,reuseExistingServer:false
  }
});
