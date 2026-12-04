const fs = require('fs');
const content = fs.readFileSync('index.html', 'utf8');

const singleIdx = content.indexOf('id="ms-subtab-single"');
console.log('Single Subtab index:', singleIdx);
if (singleIdx !== -1) {
  console.log(content.slice(singleIdx - 200, singleIdx + 600));
}

const historyViewIdx = content.indexOf('id="ms-view-history"');
console.log('History view index:', historyViewIdx);
if (historyViewIdx !== -1) {
  const endHistoryIdx = content.indexOf('</div>\n    </div>\n  </div>', historyViewIdx);
  console.log('History view ends around:', endHistoryIdx);
  console.log(content.slice(historyViewIdx, historyViewIdx + 400));
}
