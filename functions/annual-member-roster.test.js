'use strict';

const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const frontend = fs.readFileSync(process.env.FRONTEND_PATH || require.resolve('../index.html'), 'utf8');

function extractFunction(text, name) {
  const marker = `function ${name}(`;
  const start = text.indexOf(marker);
  assert(start >= 0, `${name} not found`);
  const open = text.indexOf('{', start);
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === '{') depth += 1;
    if (text[index] === '}' && --depth === 0) {
      return text.slice(start, index + 1);
    }
  }
  throw new Error(`${name} incomplete`);
}

const context = {financeRecords: [], usersCache: {}, _annualRosterYear: 2026, _annualRosterPlanFilter: ''};
vm.createContext(context);
vm.runInContext([
  extractFunction(frontend, '_annualRosterYears'),
  extractFunction(frontend, '_memberExistedByYear'),
  extractFunction(frontend, '_annualRosterStatus'),
  extractFunction(frontend, '_effectiveAnnualPeriod'),
  extractFunction(frontend, '_confirmedAnnualRenewal'),
  extractFunction(frontend, '_membershipDateKey'),
  extractFunction(frontend, '_annualRosterPaymentRecords'),
  extractFunction(frontend, '_buildAnnualRosterRows'),
  extractFunction(frontend, '_currentMemberStats'),
  extractFunction(frontend, '_annualRosterStats'),
  extractFunction(frontend, '_membershipUiYear'),
  extractFunction(frontend, '_annualRosterSummaryHtml'),
  extractFunction(frontend, '_matchesRosterPlan'),
  extractFunction(frontend, '_annualRosterFilteredRows'),
  extractFunction(frontend, '_memberStatCard'),
  extractFunction(frontend, '_selectAnnualRosterYear'),
  extractFunction(frontend, '_annualRosterPlanOptionsHtml'),
  extractFunction(frontend, '_annualRosterMissingDetails'),
].join('\n'), context);

const planOptions2026 = context._annualRosterPlanOptionsHtml();
assert(planOptions2026.includes('年費會員'));
assert(!planOptions2026.includes('銀爸銀媽'));
context._annualRosterYear = 2027;
const planOptions2027 = context._annualRosterPlanOptionsHtml();
assert(planOptions2027.includes('一般年費'));
assert(planOptions2027.includes('銀爸銀媽'));

const currentStats = context._currentMemberStats({
  annualA: {status:'approved',membershipType:'annual'},
  seniorA: {status:'approved',membershipType:'annual',membershipPlan:'annual_senior'},
  monthlyA: {status:'approved',membershipType:'monthly'},
  deletedA: {status:'deleted',membershipType:'monthly'},
  mergedA: {status:'approved',membershipType:'annual',mergedInto:'annualA'},
});
assert.strictEqual(JSON.stringify(currentStats), JSON.stringify({total:3,annual:2,monthly:1,senior:1}));

context.membershipPeriodsCache = [{membershipYear: 2040}];
const rosterYears = Array.from(context._annualRosterYears());
assert.strictEqual(rosterYears[0], 2026);
assert(rosterYears.includes(2036));
assert.strictEqual(rosterYears[rosterYears.length - 1], 2040);

const members = {
  annualA: {realName: '一般會員', status: 'approved', createdAt: '2026-02-01'},
  monthlyA: {realName: '月費會員', status: 'approved', createdAt: '2026-03-01'},
  resignedA: {realName: '離會會員', status: 'approved', createdAt: '2026-04-01'},
  blockedA: {realName: '封鎖會員', status: 'blocked', createdAt: '2026-05-01'},
  renewalA: {realName: '待續會員', status: 'approved', createdAt: '2026-06-01'},
  notRenewedA: {realName: '尚未續會', status: 'approved', createdAt: '2026-06-15'},
  missingA: {realName: '待補建會員', status: 'approved', createdAt: '2026-07-01'},
  invalidA: {realName: '無效繳費會員', status: 'approved', createdAt: '2026-07-01'},
  futureA: {realName: '未來會員', status: 'approved', createdAt: '2027-02-01'},
  pendingA: {realName: '待審核帳號', status: 'pending', createdAt: '2026-08-01'},
};

const periods = [
  {memberUid: 'annualA', memberName: '一般會員', membershipYear: 2026,
    membershipPlan: 'annual_standard', membershipPlanLabel: '一般年費',
    expiryDate: '2026-12-31', status: 'expired'},
  {memberUid: 'annualA', memberName: '一般會員', membershipYear: 2027,
    membershipType: 'annual', membershipPlan: 'annual_unclassified',
    financialRecordIds: ['paidA'],
    membershipPlanLabel: '年費會員（待分類）',
    startDate: '2027-01-01', expiryDate: '2027-12-31', status: 'scheduled'},
  {memberUid: 'monthlyA', membershipYear: 2026, membershipPlan: 'monthly',
    membershipPlanLabel: '月費', expiryDate: '2026-08-31', status: 'expired'},
  {memberUid: 'monthlyA', membershipYear: 2026, membershipPlan: 'monthly',
    membershipPlanLabel: '月費', expiryDate: '2026-10-31', status: 'expired'},
  {memberUid: 'resignedA', membershipYear: 2026,
    membershipPlan: 'annual_standard', expiryDate: '2026-12-31', status: 'resigned'},
  {memberUid: 'blockedA', membershipYear: 2026,
    membershipPlan: 'annual_standard', expiryDate: '2026-12-31', status: 'active'},
  {memberUid: 'renewalA', membershipYear: 2026,
    membershipPlan: 'annual_standard', expiryDate: '2026-12-31', status: 'expired'},
  {memberUid: 'notRenewedA', membershipYear: 2026,
    membershipType: 'annual', membershipPlan: 'annual_standard',
    expiryDate: '2026-12-31', status: 'expired'},
  {memberUid: 'renewalA', memberName: '待續會員', membershipYear: 2027,
    membershipType: 'annual', membershipPlan: 'annual_unclassified',
    membershipPlanLabel: '年費會員（待分類）', startDate: '2027-01-01',
    expiryDate: '2027-12-31', status: 'scheduled', membershipOrigin: 'renewal'},
  {memberUid: 'annualA', memberName: '一般會員', membershipYear: 2028,
    membershipType: 'annual', membershipPlan: 'annual_standard',
    membershipPlanLabel: '一般年費', startDate: '2028-01-01',
    expiryDate: '2028-12-31', status: 'scheduled', membershipOrigin: 'renewal'},
  {memberUid: 'annualA', memberName: '一般會員', membershipYear: 2029,
    membershipType: 'annual', membershipPlan: 'annual_standard',
    membershipPlanLabel: '一般年費', startDate: '2029-01-01',
    expiryDate: '2029-12-31', status: 'scheduled', membershipOrigin: 'renewal'},
];

context.financeRecords = [{
  memberId: 'annualA', type: 'annual', membershipYear: 2026,
  membershipPlan: 'annual_senior', status: 'active', amount: 1000,
}];
const rows2026 = context._buildAnnualRosterRows(2026, periods, members);
assert.strictEqual(rows2026.filter((row) => row.memberUid === 'monthlyA').length, 1);
assert.strictEqual(rows2026.find((row) => row.memberUid === 'monthlyA').expiryDate, '2026-10-31');
assert.strictEqual(rows2026.find((row) => row.memberUid === 'annualA').membershipPlan, 'annual_standard');
assert.strictEqual(rows2026.find((row) => row.memberUid === 'resignedA').status, 'resigned');
assert.strictEqual(rows2026.find((row) => row.memberUid === 'blockedA').status, 'qualified');
assert.strictEqual(rows2026.find((row) => row.memberUid === 'missingA').status, 'missing');
assert.strictEqual(rows2026.find((row) => row.memberUid === 'missingA').statusLabel, '尚無年度紀錄');
assert.strictEqual(rows2026.some((row) => row.memberUid === 'futureA'), false);
assert.strictEqual(rows2026.some((row) => row.memberUid === 'pendingA'), false);
const stats2026 = context._annualRosterStats(rows2026);
assert.strictEqual(stats2026.total, 5);
assert.strictEqual(stats2026.annual, 4);
assert.strictEqual(stats2026.monthly, 1);
assert.strictEqual(stats2026.senior, 0);

context.financeRecords = [{
  id: 'paidA', memberId: 'annualA', type: 'annual', membershipYear: 2027,
  membershipPlan: 'annual_senior', membershipExpiry: '2027-12-31',
  status: 'active', amount: 1000,
}, {
  memberId: 'missingA', type: 'annual', membershipYear: 2027,
  membershipExpiry: '2027-12-31', status: 'active', amount: 1000,
}, {
  memberId: 'renewalA', type: 'annual', membershipYear: 2027,
  membershipExpiry: '2027-12-31', status: 'active', amount: 1000,
}, {
  memberId: 'invalidA', type: 'annual', membershipYear: 2027,
  membershipExpiry: '2027-12-31', status: 'void', amount: 1000,
}, {
  memberId: 'invalidA', type: 'annual', membershipYear: 2028,
  membershipExpiry: '2028-12-31', status: 'active', amount: 1000,
}];

const rows2027 = context._buildAnnualRosterRows(2027, periods, members, '2026-11-12');
assert.strictEqual(rows2027.find((row) => row.memberUid === 'annualA').membershipPlan, 'annual_senior');
assert.strictEqual(rows2027.find((row) => row.memberUid === 'annualA').status, 'scheduled');
assert.strictEqual(rows2027.find((row) => row.memberUid === 'renewalA').statusLabel, '已繳費・待生效');
assert.strictEqual(rows2027.find((row) => row.memberUid === 'renewalA').membershipOrigin, 'renewal');
assert.strictEqual(rows2027.find((row) => row.memberUid === 'missingA').statusLabel, '已繳費、待同步');
assert.strictEqual(rows2027.find((row) => row.memberUid === 'missingA').status, 'paid_unsynced');
assert.strictEqual(rows2027.find((row) => row.memberUid === 'missingA').hasPaymentWithoutPeriod, true);
assert.strictEqual(rows2027.find((row) => row.memberUid === 'missingA').paymentRecordCount, 1);
assert.strictEqual(rows2027.find((row) => row.memberUid === 'missingA').paymentDerived, false);
assert.strictEqual(rows2027.find((row) => row.memberUid === 'missingA').membershipOrigin, '');
assert.strictEqual(rows2027.find((row) => row.memberUid === 'missingA').expiryDate, '');
assert.strictEqual(rows2027.find((row) => row.memberUid === 'invalidA').status, 'missing');
assert.strictEqual(rows2027.find((row) => row.memberUid === 'invalidA').paymentDerived, false);
assert.strictEqual(rows2027.find((row) => row.memberUid === 'notRenewedA').status, 'pending');
const stats2027 = context._annualRosterStats(rows2027);
assert.strictEqual(stats2027.total, 2);
assert.strictEqual(stats2027.annual, 0);
assert.strictEqual(stats2027.monthly, 0);
assert.strictEqual(stats2027.senior, 1);
assert.strictEqual(stats2027.unclassified, 1);
assert.strictEqual(stats2027.total, stats2027.annual+stats2027.monthly+stats2027.senior+stats2027.unclassified);
assert(context._annualRosterSummaryHtml(rows2027).includes('1 位年費會員的子分類仍待人工確認'));
Object.assign(context, {membershipPeriodsCache: periods, usersCache: members,
  membershipYearDecisionsCache: [], _memberSearch: '', _annualRosterStatusFilter: '',
  _memberMsTypeFilter: '', renderManage() {}});
const filteredUids = () => Array.from(context._annualRosterFilteredRows(), row => row.memberUid);
context._annualRosterPlanFilter = 'annual_standard';
assert.deepStrictEqual(filteredUids(), []);
context._annualRosterPlanFilter = 'annual_unclassified';
assert.deepStrictEqual(filteredUids(), ['renewalA']);
const seniorCard = context._memberStatCard('銀爸銀媽', 1, 'blue', 'annual_senior');
vm.runInContext(seniorCard.match(/onclick="([^"]+)"/)[1], context);
assert.deepStrictEqual(filteredUids(), ['annualA']);
context._selectAnnualRosterYear(2028);
assert.strictEqual(context._annualRosterPlanFilter, '');
context._annualRosterPlanFilter = 'annual_standard';
assert.deepStrictEqual(filteredUids(), ['annualA']);
context._selectAnnualRosterYear(2027);
const confirmed = periods.map(p => p.memberUid === 'renewalA' && p.membershipYear === 2027 ?
  {...p, membershipPlan:'annual_standard'} : p);
const confirmedRows = context._buildAnnualRosterRows(2027, confirmed, members, '2026-11-12');
assert(!context._annualRosterSummaryHtml(confirmedRows).includes('待人工確認'));
assert.strictEqual(context._annualRosterStats(confirmedRows).annual, 1);
assert.strictEqual(confirmedRows.find(r => r.memberUid === 'renewalA').membershipPlanLabel, '一般年費');
for (const override of [{id:'unlinked'}, {status:'void'}, {membershipYear:2028}]) {
  const original = context.financeRecords[0];
  context.financeRecords[0] = {...original, ...override};
  assert.strictEqual(context._annualRosterStats(context._buildAnnualRosterRows(
    2027, periods, members, '2026-11-12',
  )).unclassified, 2);
  context.financeRecords[0] = original;
}
const toPlan = (plan) => periods.map((period) =>
  period.memberUid === 'annualA' && period.membershipYear === 2027 ?
    {...period, membershipPlan: plan, membershipPlanLabel: ''} : period);
for (const [plan, expected] of [['annual_senior', 1], ['annual_standard', 0]]) {
  const edited = context._buildAnnualRosterRows(
    2027, toPlan(plan), members, '2026-11-12',
  );
  const stats = context._annualRosterStats(edited);
  assert.strictEqual(stats.total, 2);
  assert.strictEqual(stats.senior, expected);
  assert.strictEqual(stats.annual, 1 - expected);
  assert.strictEqual(stats.unclassified, 1);
}
context.financeRecords.push({...context.financeRecords[0], id: 'duplicate'});
assert.strictEqual(context._annualRosterStats(context._buildAnnualRosterRows(
  2027, periods, members, '2026-11-12',
)).total, 2);
context.financeRecords.pop();
const stats2028 = context._annualRosterStats([
  {status:'scheduled',membershipType:'annual',membershipPlan:'annual_standard'},
  {status:'scheduled',membershipType:'annual',membershipPlan:'annual_senior'},
  {status:'qualified',membershipType:'monthly',membershipPlan:'monthly'},
  {status:'pending',membershipType:'annual',membershipPlan:'annual_standard'},
]);
assert.strictEqual(stats2028.total, 3);
assert.strictEqual(stats2028.annual, 1);
assert.strictEqual(stats2028.monthly, 1);
assert.strictEqual(stats2028.senior, 1);
const senior2028Periods = periods.map((period) =>
  period.memberUid === 'annualA' && period.membershipYear === 2028 ?
    {...period, membershipPlan: 'annual_senior', membershipPlanLabel: '銀爸銀媽'} : period);
const senior2028 = context._buildAnnualRosterRows(
  2028, senior2028Periods, members, '2028-01-01',
);
assert.strictEqual(context._annualRosterStats(senior2028).senior, 1);
assert.strictEqual(senior2028.find((row) => row.memberUid === 'annualA').status, 'qualified');
const convertedMember = {converted:{status:'approved', membershipType:'monthly'}};
const convertedPeriods = [
  {memberUid:'converted', membershipYear:2026, membershipType:'monthly',
    membershipPlan:'monthly', startDate:'2026-01-01', expiryDate:'2026-12-31', status:'active'},
  {memberUid:'converted', membershipYear:2026, membershipType:'annual',
    membershipPlan:'annual_standard', startDate:'2026-07-01', expiryDate:'2026-11-30', status:'active'},
];
const convertedRows = context._buildAnnualRosterRows(
  2026, convertedPeriods, convertedMember, '2026-11-15',
);
assert.strictEqual(convertedRows[0].membershipType, 'annual');
assert.strictEqual(convertedRows[0].expiryDate, '2026-11-30');
assert.strictEqual(context._currentMemberStats(convertedMember, convertedRows).annual, 1);
assert.strictEqual(context._currentMemberStats(convertedMember, convertedRows).monthly, 0);

context.financeRecords = context.financeRecords.filter((record) => record.memberId !== 'renewalA');
const periodsWithoutRenewal2027 = periods.filter((period) => !(
  period.memberUid === 'renewalA' && period.membershipYear === 2027
));
const rows2027WithDecision = context._buildAnnualRosterRows(
  2027, periodsWithoutRenewal2027, members, null, [{
    memberUid: 'renewalA', membershipYear: 2027,
    status: 'not_joining', note: '本年度暫不參加',
  }],
);
assert.strictEqual(
  rows2027WithDecision.find((row) => row.memberUid === 'renewalA').status,
  'not_joining',
);
assert.strictEqual(
  rows2027WithDecision.find((row) => row.memberUid === 'renewalA').statusLabel,
  '今年不加入',
);
const rows2028AfterDecision = context._buildAnnualRosterRows(
  2028, periodsWithoutRenewal2027, members, null, [{
    memberUid: 'renewalA', membershipYear: 2027, status: 'not_joining',
  }],
);
assert.strictEqual(
  rows2028AfterDecision.find((row) => row.memberUid === 'renewalA').status,
  'missing',
);
const previousYear = [
  ['standard', 'annual', 'annual_standard', 'active'],
  ['senior', 'annual', 'annual_senior', 'expired'],
  ['monthly', 'monthly', 'monthly', 'active'],
  ['resigned', 'annual', 'annual_standard', 'resigned'],
  ['declined', 'annual', 'annual_standard', 'active'],
  ['deleted', 'annual', 'annual_standard', 'expired'],
  ['paid', 'annual', 'annual_standard', 'active'],
  ['invalid', 'annual', 'annual_standard', 'active'],
  ['older', 'annual', 'annual_standard', 'expired'],
].map(([memberUid, membershipType, membershipPlan, status]) => {
  const membershipYear = memberUid === 'older' ? 2027 : 2028;
  return {memberUid, membershipType, membershipPlan, status, membershipYear,
    startDate: membershipYear+'-01-01',
    expiryDate: membershipYear+(memberUid === 'invalid' ? '-11-30' : '-12-31')};
});
const renewalMembers = Object.fromEntries(previousYear.map(({memberUid}) =>
  [memberUid, {status:memberUid === 'deleted' ? 'deleted' : 'approved'}]));
context.financeRecords.push({memberId:'paid', type:'annual', membershipYear:2029, status:'active'});
const pending2029 = context._buildAnnualRosterRows(
  2029, previousYear, renewalMembers, '2029-01-01',
  [{memberUid:'declined', membershipYear:2028, status:'not_joining'}],
).filter((row) => row.status === 'pending').map((row) => row.memberUid);
assert.deepStrictEqual(Array.from(pending2029).sort(), ['senior', 'standard']);
context.financeRecords.pop();

const rows2027Active = context._buildAnnualRosterRows(2027, periods, members, '2027-01-01');
assert.strictEqual(rows2027Active.find((row) => row.memberUid === 'annualA').status, 'qualified');
assert.strictEqual(rows2027Active.find((row) => row.memberUid === 'missingA').status, 'paid_unsynced');
assert.strictEqual(rows2027Active.find((row) => row.memberUid === 'missingA').statusLabel, '已繳費、待同步');
const rows2028Scheduled = context._buildAnnualRosterRows(2028, periods, members, '2027-12-31');
assert.strictEqual(rows2028Scheduled.find((row) => row.memberUid === 'annualA').status, 'scheduled');
const rows2028Active = context._buildAnnualRosterRows(2028, periods, members, '2028-01-01');
assert.strictEqual(rows2028Active.find((row) => row.memberUid === 'annualA').status, 'qualified');
const rows2029Scheduled = context._buildAnnualRosterRows(2029, periods, members, '2028-12-31');
assert.strictEqual(rows2029Scheduled.find((row) => row.memberUid === 'annualA').status, 'scheduled');
const rows2029Active = context._buildAnnualRosterRows(2029, periods, members, '2029-01-01');
assert.strictEqual(rows2029Active.find((row) => row.memberUid === 'annualA').status, 'qualified');
const rows2026Historical = context._buildAnnualRosterRows(2026, periods, members, '2028-01-01');
assert.strictEqual(rows2026Historical.find((row) => row.memberUid === 'annualA').status, 'qualified');
assert.strictEqual(rows2026Historical.filter((row) => row.memberUid === 'monthlyA').length, 1);

context.financeRecords.push({memberId:'missingA',type:'annual',membershipYear:2026,
  membershipExpiry:'2026-12-31',status:'active'});
const rows2026NoFinanceFallback = context._buildAnnualRosterRows(2026, periods, members, '2026-11-12');
assert.strictEqual(rows2026NoFinanceFallback.find((row) => row.memberUid === 'missingA').status, 'missing');
assert.strictEqual(rows2026NoFinanceFallback.find((row) => row.memberUid === 'missingA').paymentDerived, false);

context.usersCache = {
  missingA: {realName:'缺年度會員',status:'approved',membershipType:'annual',memberSource:'manual'},
  deletedA: {realName:'已離會會員',status:'deleted',membershipType:'monthly',memberSource:'line'},
  futureA: {realName:'次年度會員',status:'approved',membershipType:'annual',memberSource:'manual'},
};
context.financeRecords = [{
  id:'finance-2027',memberId:'missingA',type:'annual',membershipYear:2027,
  date:'2026-11-15',amount:1200,status:'active',
}, {
  id:'finance-void',memberId:'deletedA',type:'monthly',membershipYear:2027,
  date:'2026-11-15',amount:800,status:'void',
}, {
  id:'finance-2028',memberId:'futureA',type:'annual',membershipYear:2028,
  date:'2027-11-15',amount:1200,status:'active',
}];
const missingDetails = context._annualRosterMissingDetails([
  {memberUid:'missingA',memberName:'缺年度會員',status:'missing',membershipPlanLabel:'—'},
  {memberUid:'deletedA',memberName:'已離會會員',status:'missing',membershipPlanLabel:'—'},
  {memberUid:'futureA',memberName:'次年度會員',status:'missing',membershipPlanLabel:'—'},
  {memberUid:'qualifiedA',memberName:'有效會員',status:'qualified',membershipPlanLabel:'一般年費'},
], 2027, [{memberUid:'futureA',membershipYear:2028,status:'scheduled'}]);
assert.strictEqual(missingDetails.length, 3);
assert.strictEqual(missingDetails[0].isAnomaly, true);
assert.strictEqual(missingDetails[0].records.length, 1);
assert(missingDetails[0].reason.includes('有效年／月費紀錄'));
assert.strictEqual(missingDetails[1].isAnomaly, false);
assert.strictEqual(missingDetails[1].relatedRecords.length, 1);
assert(missingDetails[1].excludedReason.includes('已離會'));
assert.strictEqual(missingDetails[2].isAnomaly, false);
assert(missingDetails[2].excludedReason.includes('正確年度資格'));

const rosterFunction = extractFunction(frontend, '_buildAnnualRosterRows');
assert(rosterFunction.includes('var rosterPeriods=memberPeriods'));
assert(!rosterFunction.includes("source:'financial_record_preview'"));
assert(!rosterFunction.includes('member.membershipExpiry'));
assert(frontend.includes('aria-label="會員年度"'));
assert(frontend.includes('markMembershipYearNotJoining'));
assert(frontend.includes('revokeMembershipYearNotJoining'));
assert(frontend.includes('>今年不加入</option>'));
assert(frontend.includes('今年不加入（'));
assert(frontend.includes("{key:'manage',label:'會員管理'}"));
assert(frontend.includes("{key:'roster',label:'年度會員名冊'}"));
assert(frontend.includes("{key:'stats',label:'會員統計'}"));
assert(frontend.includes('ANNUAL_ROSTER_PAGE_SIZE=10'));
assert(frontend.includes("_callBookingFunction('getAnnualMemberRosterExport'"));
assert(frontend.includes('annualRosterTable'));
assert(frontend.includes("_memberStatCard('總會員',currentStats.total"));
assert(frontend.includes("_memberStatCard('年費會員',currentStats.annual"));
assert(frontend.includes("_memberStatCard('月費會員',currentStats.monthly"));
assert(frontend.includes("_memberStatCard('銀爸銀媽',currentStats.senior"));
assert(frontend.includes("Number(_annualRosterYear)>=2027?_memberStatCard('銀爸銀媽'"));
assert(frontend.includes("supportsSenior=Number(_annualRosterYear)>=2027"));
assert(frontend.includes('aria-label="查看尚無年度紀錄明細"'));
assert(frontend.includes('已排除但可查詢'));
assert(!frontend.includes('id="memberRoleSwitcher"'));
assert(!frontend.includes('_memberManageView'));
assert(!frontend.includes('function _renderAnnualRosterTab('));

console.log('annual member roster tests passed');
