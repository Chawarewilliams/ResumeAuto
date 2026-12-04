const fs = require('fs');
const content = fs.readFileSync('index.html', 'utf8');

const mailStoreIdx = content.indexOf('id="panel-mailstore"');
console.log('mailStoreIdx:', mailStoreIdx);
if (mailStoreIdx !== -1) {
  console.log('Snippet of panel-mailstore:');
  console.log(content.slice(mailStoreIdx, mailStoreIdx + 800));
}

// Check scripts in index.html
const scripts = content.split('<script');
console.log('Total <script tags:', scripts.length - 1);

// Check if any error boundary or JS functions exist
const hasMailStoreCheckSingle = content.includes('mailStoreCheckSingle');
const hasMailStoreCheckBatch = content.includes('mailStoreCheckBatch');
const hasInit3DTilt = content.includes('init3DTiltEngine');
console.log({ hasMailStoreCheckSingle, hasMailStoreCheckBatch, hasInit3DTilt });
