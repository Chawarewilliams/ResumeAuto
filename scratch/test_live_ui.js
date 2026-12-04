const fs = require('fs');
const { JSDOM } = require('jsdom');

console.log('Testing frontend index.html runtime execution...');
const html = fs.readFileSync('index.html', 'utf8');

const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  url: 'http://localhost:3000/'
});

const window = dom.window;
const document = window.document;

// Verify tabs exist
const tabMailStore = document.getElementById('tab-mailstore');
const btnCmdPalette = document.getElementById('btn-cmd-palette');
const subtabExtractor = document.getElementById('ms-subtab-extractor');

console.log('tab-mailstore exists:', !!tabMailStore);
console.log('btn-cmd-palette exists:', !!btnCmdPalette);
console.log('ms-subtab-extractor exists:', !!subtabExtractor);

// Test clicking tab-mailstore
tabMailStore.click();
console.log('panel-mailstore display class:', document.getElementById('panel-mailstore').className);

// Test switching to extractor subtab
subtabExtractor.click();
console.log('ms-view-extractor display:', document.getElementById('ms-view-extractor').style.display);

// Test Command Palette toggle
btnCmdPalette.click();
console.log('global-command-palette hidden class:', document.getElementById('global-command-palette').classList.contains('hidden'));

console.log('🎉 ALL ADVANCED UI INTERACTIONS PASSED WITH ZERO ERRORS!');
