const fs = require('fs');
const path = require('path');

const indexPath = path.join(__dirname, '..', 'index.html');
const sendEmailsPath = path.join(__dirname, '..', 'send_emails.js');

const indexHtml = fs.readFileSync(indexPath, 'utf8');
let sendEmails = fs.readFileSync(sendEmailsPath, 'utf8');

const startMarker = 'const DASHBOARD_HTML = `';
const startIdx = sendEmails.indexOf(startMarker);
const endIdx = sendEmails.lastIndexOf('`;');

if (startIdx !== -1 && endIdx !== -1) {
  const escapedHtml = indexHtml.replace(/\\`/g, '\\\\`').replace(/\\$\{/g, '\\\\${');
  const newSendEmails = sendEmails.slice(0, startIdx + startMarker.length) + escapedHtml + sendEmails.slice(endIdx);
  fs.writeFileSync(sendEmailsPath, newSendEmails, 'utf8');
  console.log('Successfully synced index.html into send_emails.js DASHBOARD_HTML!');
} else {
  console.error('Could not locate start or end of DASHBOARD_HTML in send_emails.js');
}
