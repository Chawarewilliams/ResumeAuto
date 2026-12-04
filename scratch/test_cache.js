const fs = require('fs');
const path = require('path');

class SentLogCache {
  constructor(filePath) {
    this.filePath = filePath;
    this.lastMtime = 0;
    this.emailMap = new Map();
    this.domainMap = new Map();
    this.parsedLines = [];
    this.totalSent = 0;
  }

  ensureFresh() {
    if (!fs.existsSync(this.filePath)) {
      this.emailMap.clear();
      this.domainMap.clear();
      this.parsedLines = [];
      this.totalSent = 0;
      return;
    }
    const stat = fs.statSync(this.filePath);
    if (stat.mtimeMs !== this.lastMtime) {
      const content = fs.readFileSync(this.filePath, 'utf8');
      const lines = content.split('\n').filter(Boolean);
      this.emailMap.clear();
      this.domainMap.clear();
      const parsed = [];

      for (const line of lines) {
        const parts = line.trim().split('|');
        if (parts.length >= 1) {
          const email = parts[0].toLowerCase().trim();
          const date = parts[1] || 'Unknown';
          const hour = parts[2] ? `${parts[2].padStart(2, '0')}:00` : 'Unknown';
          let daysAgo = null;
          if (date && date.includes('-')) {
            const diffMs = Date.now() - new Date(date).getTime();
            daysAgo = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
          }
          const rec = { email: parts[0].trim(), date, hour, daysAgo, source: 'sent_log' };
          parsed.push(rec);

          // Add to email map
          let list = this.emailMap.get(email);
          if (!list) {
            list = [];
            this.emailMap.set(email, list);
          }
          list.push(rec);

          // Add to domain map
          if (email.includes('@')) {
            const domain = email.split('@')[1];
            let domSet = this.domainMap.get(domain);
            if (!domSet) {
              domSet = new Set();
              this.domainMap.set(domain, domSet);
            }
            domSet.add(parts[0].trim());
          }
        }
      }

      this.parsedLines = parsed;
      this.totalSent = parsed.length;
      this.lastMtime = stat.mtimeMs;
    }
  }

  getRecords(email) {
    this.ensureFresh();
    const clean = (email || '').toLowerCase().trim();
    return this.emailMap.get(clean) || [];
  }

  hasSent(email) {
    this.ensureFresh();
    const clean = (email || '').toLowerCase().trim();
    return this.emailMap.has(clean);
  }

  getDomainColleagues(domain, excludeEmail = '') {
    this.ensureFresh();
    const dom = (domain || '').toLowerCase().trim();
    const exc = (excludeEmail || '').toLowerCase().trim();
    const set = this.domainMap.get(dom);
    if (!set) return [];
    const res = [];
    for (const em of set) {
      if (em.toLowerCase() !== exc) {
        const recs = this.emailMap.get(em.toLowerCase());
        const lastRec = recs ? recs[recs.length - 1] : null;
        res.push({ email: em, date: lastRec?.date || 'Unknown' });
      }
    }
    return res;
  }

  getTotalCount() {
    this.ensureFresh();
    return this.totalSent;
  }

  getAllRecords() {
    this.ensureFresh();
    return this.parsedLines;
  }
}

const cache = new SentLogCache(path.join(__dirname, '..', 'sent_log.txt'));
console.time('Init and Load Cache');
cache.ensureFresh();
console.timeEnd('Init and Load Cache');

console.log('Total sent:', cache.getTotalCount());
console.time('10,000 O(1) Lookups');
for (let i = 0; i < 10000; i++) {
  cache.hasSent('spruha.bhagde@zensar.com');
  cache.getDomainColleagues('zensar.com', 'spruha.bhagde@zensar.com');
}
console.timeEnd('10,000 O(1) Lookups');
