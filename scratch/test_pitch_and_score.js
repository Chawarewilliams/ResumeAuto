function calculateQualityScore({ isPersonal, isFresh, hasColleagues, isBlocked, hasMx }) {
  if (isBlocked) return { score: 0, grade: 'F', badge: 'Blocked / Suppressed' };
  let score = 0;
  if (!isPersonal) score += 30; else score += 10;
  if (isFresh) score += 35;
  if (hasMx) score += 20;
  if (!hasColleagues) score += 15; else score += 5;

  let grade = 'C';
  let badge = 'Standard Target';
  if (score >= 90) { grade = 'A+'; badge = 'Tier-1 Elite Lead'; }
  else if (score >= 75) { grade = 'A'; badge = 'High Priority Corporate'; }
  else if (score >= 60) { grade = 'B'; badge = 'Moderate Priority'; }

  return { score, grade, badge };
}

console.log('Test Fresh Corporate Lead:', calculateQualityScore({ isPersonal: false, isFresh: true, hasColleagues: false, isBlocked: false, hasMx: true }));
console.log('Test Personal Email (Gmail):', calculateQualityScore({ isPersonal: true, isFresh: true, hasColleagues: false, isBlocked: false, hasMx: true }));
console.log('Test Already Sent:', calculateQualityScore({ isPersonal: false, isFresh: false, hasColleagues: true, isBlocked: false, hasMx: true }));
