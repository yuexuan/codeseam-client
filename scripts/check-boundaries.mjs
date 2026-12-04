import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
function walk(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(path.join(dir,entry.name)):[path.join(dir,entry.name)]);}
const problems=[];
const requiredDarkTokens=[
  '--text','--secondary','--muted',
  '--brand','--brand-strong','--brand-fill','--brand-fill-hover',
  '--success','--warning','--danger','--danger-fill',
  '--surface','--surface-solid','--surface-hover','--control-bg',
  '--line','--line-strong','--separator',
  '--hover','--overlay',
  '--badge-fill','--selected-surface','--nav-active','--selected-line','--connected-surface',
  '--primary-fill','--success-fill',
  '--window-edge','--window-highlight',
  '--app-background','--panel-body','--panel-band','--icon-tile',
  '--shadow','--shadow-dropdown','--inset',
];
for(const file of walk('src')){
 const normalized=file.replaceAll('\\','/'); const text=readFileSync(file,'utf8');
 if(!normalized.startsWith('src/bindings/')&&/\binvoke\s*[(<]/.test(text))problems.push(`${file}: direct invoke`);
 if(normalized.startsWith('src/components/')&&/from ['"].*(?:services|features|app)\//.test(text))problems.push(`${file}: component depends on business`);
 if(normalized.startsWith('src/services/')&&/from ['"].*(?:features|components|app)\//.test(text))problems.push(`${file}: service depends on UI`);
 if(normalized.startsWith('src/features/')&&/from ['"]@tauri-apps/.test(text))problems.push(`${file}: feature depends on platform`);
 if(normalized.endsWith('.css')&&!normalized.startsWith('src/styles/')&&/#[a-f\d]{3,8}\b|rgba?\(/i.test(text))problems.push(`${file}: colors outside tokens`);
 if(normalized.endsWith('.css')&&!normalized.startsWith('src/styles/')&&/background(?:-color)?\s*:\s*[^;]*var\(--(?:brand-strong|danger)\)/.test(text))problems.push(`${file}: ink token (--brand-strong/--danger) used as background; use --brand-fill/--danger-fill`);
 if(normalized.endsWith('.css')&&!normalized.startsWith('src/styles/')&&/@keyframes\s+(?:spin|rotate|prepare-spin)\b/i.test(text))problems.push(`${file}: duplicate spin @keyframes; use global codeseam-spin from base.css`);
 if(normalized.endsWith('.css')){
   const seenMedia=new Set();
   let lastWidth=Infinity;
   for(const match of text.matchAll(/@media\s*\(([^)]+)\)/g)){
     const condition=match[1].replace(/\s+/g,' ').trim();
     if(seenMedia.has(condition))problems.push(`${file}: duplicate @media (${condition})`);
     seenMedia.add(condition);
     const widthMatch=condition.match(/^width\s*<=\s*(\d+(?:\.\d+)?)px$/);
     if(widthMatch){
       const width=Number(widthMatch[1]);
       if(width>lastWidth)problems.push(`${file}: inverted media width order (${width}px after ${lastWidth}px)`);
       lastWidth=width;
     }
   }
 }
}
const tokensText=readFileSync('src/styles/tokens.css','utf8');
const darkStart=tokensText.indexOf('@media (prefers-color-scheme: dark)');
const darkEnd=tokensText.indexOf('@media (prefers-reduced-transparency',darkStart);
if(darkStart===-1||darkEnd===-1){
  problems.push('src/styles/tokens.css: missing dark theme block');
}else{
  const darkBlock=tokensText.slice(darkStart,darkEnd);
  for(const token of requiredDarkTokens){
    if(!new RegExp(`${token}\\s*:`).test(darkBlock))problems.push(`src/styles/tokens.css: missing dark theme override for ${token}`);
  }
}
for (const file of walk('src-tauri/src')) {
  const relative = path.relative('src-tauri/src', file).split(path.sep).join('/');
  const [layer] = relative.split('/');
  if (relative.endsWith('.ps1') && layer !== 'platform') {
    problems.push(file + ': Windows scripts belong with their platform adapter');
  }
  if (!relative.endsWith('.rs')) continue;
  const source = readFileSync(file, 'utf8');
  if (layer !== 'desktop' && /\b(?:tauri|tauri_specta)::/.test(source)) {
    problems.push(file + ': Tauri API outside desktop');
  }
  if (layer === 'domain' && /\b(?:application|desktop|infrastructure|platform)::/.test(source)) {
    problems.push(file + ': domain depends on an outer layer');
  }
  if (['application', 'infrastructure'].includes(layer)) {
    const windowsApi = /\b(?:windows_sys::|std::os::windows|platform::windows\b)/;
    const powershellScript = /include_(?:str|bytes)!\([^)]*\.ps1"/;
    if (windowsApi.test(source) || powershellScript.test(source)) {
      problems.push(file + ': access Windows through a platform capability');
    }
  }
}
if(problems.length){console.error(problems.join('\n'));process.exit(1);}
console.log('PASS: source layer and style boundaries');
