import { build, transform } from 'esbuild';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
const js = (await build({ entryPoints:['src/main.js'],bundle:true,minify:true,target:['chrome75'],format:'iife',write:false,legalComments:'none',loader:{'.jpg':'dataurl'} })).outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
const css = (await transform(await readFile('src/styles.css','utf8'),{loader:'css',minify:true,target:'chrome75'})).code.replace(/<\/style/gi,'<\\/style');
const csp = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; font-src 'self'; img-src data: blob:; media-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'";
const html = `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#FFD21E"><meta http-equiv="Content-Security-Policy" content="${csp}"><title>Saku Harian Android</title><style>${css}</style></head><body><div id="app"><noscript>Aplikasi memerlukan JavaScript.</noscript></div><dialog id="modal" aria-label="Dialog"></dialog><script>${js}</script></body></html>`;
await mkdir('../android/app/src/main/assets',{recursive:true});
await writeFile('../android/app/src/main/assets/index.html',html);
console.log(`Android web assets: ${Buffer.byteLength(html)} bytes`);
