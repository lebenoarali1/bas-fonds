// Captures du moteur, pas des illustrations. Exécuter npm run build avant ce script.
// CHROME_PATH=/tmp/chromium E2E_SOFTWARE_GL=1 node scripts/capture-heros-v5.mjs
import { launch } from '../e2e/helpers.mjs';
import { mkdirSync } from 'node:fs';
const out=process.env.SHOT_DIR||'captures-v5';
mkdirSync(out,{recursive:true});
const {browser,page,errors}=await launch({width:1400,height:850,initialOptions:{quality:1,fow:true,attack:'devore',cones:'etendu'}});
const capture=async (name)=>page.screenshot({path:out+'/'+name+'.jpg',type:'jpeg',quality:90});
try {
  if(!process.argv.includes('--jeu-seul')){
  await page.click('.mb:has-text("Atelier des personnages")');
  await page.waitForFunction('__sea.state==="atelier"');
  await page.click('button[data-q="2"]');
  if(await page.locator('#atSpin').evaluate(b=>b.classList.contains('on')))await page.click('#atSpin');
  for(const k of ['crabe','seiche','calamar']){
    await page.click('button[data-k="'+k+'"]');
    if(!await page.locator('#atPause').evaluate(b=>b.classList.contains('on')))await page.click('#atPause');
    // Deux vues : profil de départ, puis trois quarts légèrement plongeant.
    await page.waitForTimeout(650);
    await capture('02-'+k+'-profil');
    await page.mouse.move(900,400);await page.mouse.down();await page.mouse.move(965,457,{steps:10});await page.mouse.up();
    await page.waitForTimeout(650);await capture('02-'+k+'-3q');
    await page.mouse.move(965,457);await page.mouse.down();await page.mouse.move(900,400,{steps:10});await page.mouse.up();
    console.log(k,await page.evaluate('__sea.measureSpecies("'+k+'")'),await page.evaluate('__sea.atelier.measure()'));
  }
  await page.click('button[data-k="seiche"]');await page.click('button[data-a="camo"]');
  if(await page.locator('#atPause').evaluate(b=>b.classList.contains('on')))await page.click('#atPause');
  await page.waitForTimeout(2300);await capture('02-seiche-camouflage');
  await page.click('#atBack');
  }
  // Partie réelle : dangers, brouillard et vision d’origine. La qualité est fixée à 1 en rendu logiciel.
  await page.click('.scr.on .mb.big:has-text("Jouer")');await page.waitForFunction('__sea.state === "play"');
  await page.waitForTimeout(900);await capture('02-heros-en-jeu');
  console.log('Niveau',await page.evaluate('__sea.level.name'),'console',errors);
  if(errors.length)throw Error(errors.join('\n'));
} finally { await browser.close(); }
