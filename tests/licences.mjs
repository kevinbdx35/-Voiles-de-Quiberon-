// Le site publié doit contenir la licence du jeu et le texte complet de celles des bibliothèques embarquées.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n').trim();
const published = read('public/licences.txt');
const { dependencies, devDependencies } = JSON.parse(read('package.json'));
const shipped = Object.keys({ ...dependencies, ...devDependencies }).filter((name) => name !== 'vite'); // vite n'est pas distribué

assert.ok(published.startsWith(read('LICENSE')), 'public/licences.txt ne reprend pas LICENSE');
for (const name of shipped) assert.ok(published.includes(read(`node_modules/${name}/LICENSE`)), `texte de licence absent ou périmé : ${name}`);
assert.match(published, /earcut[\s\S]*Copyright \(c\) \d+, Mapbox/, 'licence de earcut, inclus dans three.js');
console.log(`licences : ${shipped.length + 1} textes de tiers publiés avec celle du jeu`);
