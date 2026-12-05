const { chromium } = require('playwright');
const BASE = 'http://127.0.0.1:8787';
async function start(opts = {}) {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, ...opts });
  const p = await ctx.newPage();
  p.errs = [];
  p.on('console', m => m.type() === 'error' && p.errs.push(m.text()));
  p.on('pageerror', e => p.errs.push('PAGEERROR ' + e.message));
  return { b, ctx, p };
}
async function login(p, u, pw) {
  await p.goto(BASE + '/');
  await p.getByLabel('Username').fill(u);
  await p.getByLabel('Password').fill(pw);
  await p.getByRole('button', { name: 'Sign In' }).click();
}
module.exports = { start, login, BASE };
