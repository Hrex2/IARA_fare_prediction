import {defineConfig} from '@playwright/test';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
const port=Number(process.env.IARA_TEST_PORT??8125);
const baseURL='http://127.0.0.1:'+port;
const localPython=join(process.cwd(),'.venv',process.platform==='win32'?'Scripts':'bin',process.platform==='win32'?'python.exe':'python');
const configuredPython=process.env.IARA_PYTHON??(existsSync(localPython)?localPython:'python');
const pythonCommand=configuredPython==='python'?configuredPython:'"'+configuredPython.replaceAll('"','\\"')+'"';
process.env.IARA_PYTHON=configuredPython;
export default defineConfig({
  testDir:'tests',testMatch:'*.spec.ts',timeout:90000,expect:{timeout:15000},workers:Number(process.env.PLAYWRIGHT_WORKERS??3),use:{baseURL},
  webServer:{
    command:pythonCommand+' -m backend.observations migrate && '+pythonCommand+' -m uvicorn backend.main:app --host 127.0.0.1 --port '+port,
    env:{IARA_OBSERVATIONS_DB:join(tmpdir(),'iara-browser-'+randomUUID()+'.sqlite3'),IARA_WATCH_NOW:'2026-11-28T08:00:00+05:30'},
    url:baseURL+'/api/config',timeout:120000,reuseExistingServer:false
  }
});
