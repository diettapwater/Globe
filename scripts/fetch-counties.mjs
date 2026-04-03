import https from 'https';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { feature } from 'topojson-client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, '../public/data');
fs.mkdirSync(outDir, { recursive: true });

function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return get(res.headers.location).then(resolve).catch(reject);
      }
      if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode} from ${url}`));
      const chunks = [];
      res.on('data', d => chunks.push(d));
      res.on('end', () => resolve(Buffer.concat(chunks).toString()));
    }).on('error', reject);
  });
}

const CDN_URL = 'https://cdn.jsdelivr.net/npm/us-atlas@3/counties-10m.json';
process.stdout.write('Fetching US counties TopoJSON... ');
const body = await get(CDN_URL);
const topo = JSON.parse(body);

const gj = feature(topo, topo.objects.counties);
// Add FIPS as a property (feature.id is already the 5-digit FIPS)
gj.features.forEach(f => {
  f.properties = f.properties || {};
  f.properties.FIPS = String(f.id).padStart(5, '0');
});

fs.writeFileSync(path.join(outDir, 'us-counties.json'), JSON.stringify(gj));
console.log(`✓ ${gj.features.length} counties`);
console.log('Saved to public/data/us-counties.json');
