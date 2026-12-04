// Transpile web-facing API (TS) to JS and point its imports at the test shims.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const require = createRequire('/opt/oai-docgen/node_modules/');
const ts = require('typescript');
const here = path.dirname(new URL(import.meta.url).pathname);
const src = fs.readFileSync(path.join(here, '../../neon-function/quote-api.ts'), 'utf8');
let out = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
out = out.replace("from 'hono/cors'", "from './shims/hono-cors.mjs'").replace("from 'hono'", "from './shims/hono.mjs'")
  .replace("from '@neondatabase/serverless'", "from './shims/neon.mjs'").replace("from 'jose'", "from './shims/jose.mjs'");
fs.mkdirSync(path.join(here, '.build'), { recursive: true });
fs.writeFileSync(path.join(here, 'quote-api.built.mjs'), out);
console.log('built', out.length, 'bytes');
