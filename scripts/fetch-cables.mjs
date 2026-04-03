import https from 'https';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, '../public/data');
fs.mkdirSync(outDir, { recursive: true });

function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
        'Referer': 'https://www.submarinecablemap.com/',
        'Accept': 'application/json, */*',
      },
    }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return get(res.headers.location).then(resolve).catch(reject);
      }
      if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode} from ${url}`));
      let body = '';
      res.on('data', d => body += d);
      res.on('end', () => resolve(body));
    }).on('error', reject);
  });
}

const urls = [
  ['https://www.submarinecablemap.com/api/v3/cable/cable-geo.json', 'cable-geo.json'],
  ['https://www.submarinecablemap.com/api/v3/landing-point/landing-point-geo.json', 'landing-point-geo.json'],
];

for (const [url, filename] of urls) {
  process.stdout.write(`Fetching ${filename}... `);
  const body = await get(url);
  // validate it's JSON
  JSON.parse(body);
  fs.writeFileSync(path.join(outDir, filename), body);
  console.log('✓');
}

console.log('\nDone — cable data saved to public/data/');
console.log('Restart npm run dev to serve the new files.');
