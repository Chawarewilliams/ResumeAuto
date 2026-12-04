const fs = require('fs');

console.log('--- SYNCING index.html TO send_emails.js DASHBOARD_HTML ---');

const indexHtml = fs.readFileSync('index.html', 'utf8');
let sendEmailsJs = fs.readFileSync('send_emails.js', 'utf8');

// Escape backticks and ${ for template literal in send_emails.js
const escapedHtml = indexHtml
  .replace(/\\/g, '\\\\')
  .replace(/`/g, '\\`')
  .replace(/\$\{/g, '\\${');

const marker = 'const DASHBOARD_HTML = `';
const startIdx = sendEmailsJs.indexOf(marker);
if (startIdx === -1) {
  console.error('Could not find const DASHBOARD_HTML in send_emails.js');
  process.exit(1);
}

const endMarker = '`;\n\n// ─── UTILITY HELPERS';
const endIdx = sendEmailsJs.indexOf(endMarker, startIdx);
if (endIdx === -1) {
  // Try alternate end marker
  const altEndMarker = '`;\n';
  const nextAppListen = sendEmailsJs.indexOf('\n// ─── START', startIdx);
  console.log('Looking for end marker near:', nextAppListen);
  const endSlice = sendEmailsJs.slice(startIdx + marker.length);
  const closingBacktickIdx = endSlice.lastIndexOf('`;');
  if (closingBacktickIdx === -1) {
    console.error('Could not find closing backtick of DASHBOARD_HTML');
    process.exit(1);
  }
  const fullEndIdx = startIdx + marker.length + closingBacktickIdx;
  sendEmailsJs = sendEmailsJs.slice(0, startIdx + marker.length) + escapedHtml + sendEmailsJs.slice(fullEndIdx);
} else {
  sendEmailsJs = sendEmailsJs.slice(0, startIdx + marker.length) + escapedHtml + sendEmailsJs.slice(endIdx);
}

fs.writeFileSync('send_emails.js', sendEmailsJs, 'utf8');
console.log('✅ send_emails.js DASHBOARD_HTML synced successfully!');
