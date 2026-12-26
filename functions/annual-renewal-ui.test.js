'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
const server = fs.readFileSync(require.resolve('./index.js'), 'utf8');
const harness = fs.readFileSync(require.resolve('./booking-extension.integration.test.js'), 'utf8');
const {db, functions} = new Function('require',
  harness.slice(0, harness.indexOf('const member ='))+'\nreturn {db,functions};')(require);
function extract(source, name) {
  const start = source.indexOf('function '+name+'(');
  assert(start >= 0, name);
  return source.slice(source.slice(start-6,start)==='async '?start-6:start,
    source.indexOf('\n}',start)+2);
}
const ctx = {
  membershipPeriodsLoaded:true, membershipPeriodsCache:[], financeRecords:[],
  usersCache:{}, currentUser:{uid:'admin'}, _currentRole:() => 'admin', isAdminLike:() => true,
  _annualRosterYear:2027, ADMIN_ROLES:new Set(['owner','admin']),
  LEGACY_MEMBERSHIP_FALLBACK_END:'2026-12-31',
  _newRenewalIdempotencyKey:() => 'test-confirm',
  _callBookingFunction:async (name, data) => ({data:await functions[name].run({auth:{uid:'admin'},data})}),
};
vm.runInNewContext([
  ...['_profileMembershipDate','_profileMembershipDisplay','_memberExpiryReminder',
    '_memberYearPeriods','_effectiveAnnualPeriod','_hasResignedBookingYear','_membershipDateKey',
    '_confirmedAnnualRenewal','_adminExpiryReminderStatus','_financeYearFeeStatus','_calcMemberFeeStatus',
    '_memberManagementPeriodState','_mPic','getExpiringMembers','_monthlyExpiryReminderItems',
    '_monthlyExpiryReminderHtml','_expiryRenewalLine','_esc',
    '_membershipUiYear','_frontendMembershipAccess','_canManageMembershipYear','_annualRosterStatus',
    '_annualRosterPaymentRecords','_memberExistedByYear','_buildAnnualRosterRows','_annualRosterStats',
    '_annualRosterSummaryHtml','_annualClassificationItems','_saveAnnualClassification']
    .map(name => extract(html,name)),
  ...['cleanString','normaliseExpiryDate','isEligibleMember','evaluateMembershipAccess']
    .map(name => extract(server,name)),
].join('\n'), ctx);
const annual = (year, plan, status) => ({
  id:'p'+year, memberUid:'m', membershipYear:year, membershipType:'annual',
  membershipPlan:plan, status, startDate:year+'-01-01', expiryDate:year+'-12-31',
});
const old = annual(2026,'annual_standard','active');
const next = {...annual(2027,'annual_unclassified','scheduled'),financialRecordId:'f2027'};
const later = annual(2028,'annual_senior','scheduled');
const member = {uid:'m', realName:'測試會員', role:'member', status:'approved', membershipExpiry:'2026/12/31'};
ctx.membershipPeriodsCache = [old,next,later];
ctx.usersCache = {m:member};
const before = '2026-12-31T15:59:59Z', after = '2026-12-31T16:00:00Z';
assert.equal(ctx._profileMembershipDisplay(member,'m',before).renewal,2027);
assert.equal(ctx._profileMembershipDisplay(member,'m',before).expiry,'2027-12-31');
assert.equal(ctx._memberExpiryReminder(member,before),null);
assert.equal(ctx._profileMembershipDisplay(member,'m',after).renewal,2028);
assert.equal(ctx._profileMembershipDisplay(member,'m','2027-12-31').expiry,'2028-12-31');
for (const p of [[old,next],[old]]) {
  const renewed = p.length===2;
  assert(ctx._frontendMembershipAccess(member,p,'2026-12-31',true).allowed);
  assert.equal(ctx._frontendMembershipAccess(member,p,'2027-01-01',true).allowed,renewed);
  assert.equal(ctx.evaluateMembershipAccess(member,'2027-01-01',p).allowed,renewed);
  assert.equal(ctx.evaluateMembershipAccess(member,'2026-12-31',p).expiry,'2026-12-31');
}
ctx.membershipPeriodsCache=[old];
assert.equal(ctx._memberExpiryReminder(member,before).kind,'today');
assert.equal(ctx._memberExpiryReminder(member,after).kind,'expired');
ctx.membershipPeriodsCache=[old,{...next,status:'resigned'}];
assert.equal(ctx._profileMembershipDisplay(member,'m',before).renewal,null);
ctx.membershipPeriodsCache=[old,next];

for (const year of [2026,2027,2028]) {
  const date=year+'-12-30';
  const current=annual(year,'annual_standard','active');
  const prepaid=annual(year+1,'annual_standard','scheduled');
  for(const plan of ['annual_standard','annual_senior','annual_unclassified']) {
    ctx.membershipPeriodsCache=[current,{...prepaid,membershipPlan:plan}];
    assert.equal(ctx.getExpiringMembers([member],null,date).length,0);
    assert.equal(ctx.getExpiringMembers([member],year,date).length,0);
    assert.equal(ctx.getExpiringMembers([member],year+1,date).length,0);
    assert.equal(ctx._profileMembershipDisplay(member,'m',date).renewal,year+1);
    assert.equal(ctx._buildAnnualRosterRows(year+1,ctx.membershipPeriodsCache,ctx.usersCache,date)[0].status,'scheduled');
    const monthly={...current,membershipType:'monthly',membershipPlan:'monthly'};
    ctx.membershipPeriodsCache=[monthly,{...prepaid,membershipPlan:plan}];
    assert.equal(ctx._monthlyExpiryReminderItems(year,[member],date).length,0);
    ctx.membershipPeriodsCache[0]={...monthly,expiryDate:year+'-12-27'};
    const [gap]=ctx.getExpiringMembers([member],year,date);
    assert.equal(gap.renewalYear,year+1);
    assert.equal(gap.status,'overdue');
    const markup=ctx._monthlyExpiryReminderHtml(year,[member],date);
    assert.match(markup,/已到期 3 天<\/span>/);
    assert.match(markup,/離會<\/button><\/div><\/div><div[^>]*>\d{4} 年度已續會/);
  }
  for(const invalid of [{status:'revoked'},{status:'resigned'},{status:'cancelled'},{startDate:(year+1)+'-02-01'}]){
    ctx.membershipPeriodsCache=[current,{...prepaid,...invalid}];
    assert.equal(ctx.getExpiringMembers([member],year,date).length,1);
  }
}
ctx.membershipPeriodsCache=[old,next];
assert.equal(ctx._profileMembershipDisplay(member,'m',after).expiry,'2027-12-31');
assert.equal(ctx._memberExpiryReminder(member,after),null);
const lapsed={...member,membershipExpiry:'2026/10/31'};
const expiredPeriod={...old,status:'expired',expiryDate:'2026-10-31'};
ctx.membershipPeriodsCache=[expiredPeriod,next];
assert.equal(ctx._profileMembershipDisplay(lapsed,'m',before).renewal,2027);
assert.equal(ctx._memberExpiryReminder(lapsed,before).kind,'expired');
assert.equal(ctx._frontendMembershipAccess(lapsed,[expiredPeriod,next],'2026-12-31',true).allowed,false);
assert.equal(ctx._profileMembershipDisplay({...member,status:'blocked'},'m',before).renewal,null);
ctx.membershipPeriodsCache=[old,next];

async function test(){
  const finance={id:'f2027',memberId:'m',type:'annual',membershipYear:2027,status:'active',amount:2000,date:'2026-11-10'};
  const pastFinance={...finance,id:'f2026',membershipYear:2026,date:'2026-01-01'};
  ctx.financeRecords=[finance,pastFinance];
  const write=(collection,data)=>db.collection(collection).doc(data.id).set(data);
  const read=async(collection,id)=>(await db.collection(collection).doc(id).get()).data();
  await Promise.all([write('members',{...member,id:'m'}),
    write('members',{id:'admin',role:'admin',status:'approved'}),
    write('membershipPeriods',old),write('membershipPeriods',next),
    write('financialRecords',finance),write('financialRecords',pastFinance)]);
  // The legacy backfill accepts 2026/2027 only. Preview a separate 2027 fixture.
  await write('members',{...member,id:'preview-member',membershipType:'annual'});
  const previewFinance={...finance,id:'preview-finance',memberId:'preview-member',
    accountingDate:'2027-01-01',membershipExpiry:'2027/12/31'};
  await write('financialRecords',previewFinance);
  const preview=await functions.backfillMembershipPeriod.run({auth:{uid:'admin'},data:{
    financialRecordId:'preview-finance',membershipPlan:'annual_unclassified',dryRun:true
  }});
  assert(preview.dryRun);
  assert.equal(preview.period.startDate,'2027-01-01');
  assert.equal(preview.period.expiryDate,'2027-12-31');
  assert.deepEqual(preview.period.financialRecordIds,['preview-finance']);
  assert.equal(await read('membershipPeriods',preview.membershipPeriodId),undefined);
  assert.equal(await read('membershipPeriodOperations',preview.operationId),undefined);
  assert.deepEqual(await read('financialRecords','preview-finance'),previewFinance);
  const rows=()=>ctx._buildAnnualRosterRows(2027,ctx.membershipPeriodsCache,ctx.usersCache,'2026-12-31');
  ctx.membershipPeriodsCache=[old];
  assert.equal(rows()[0].status,'paid_unsynced');
  assert.equal(ctx._annualRosterStats(rows()).total,0);
  assert.equal(ctx._frontendMembershipAccess(member,[old],'2027-01-01',true).allowed,false);
  ctx.membershipPeriodsCache=[old,{...next,source:'membership_period_backfill'}];
  assert.equal(rows()[0].statusLabel,'已續會・待生效');
  assert.equal(ctx._annualRosterStats(rows()).total,1);
  ctx.membershipPeriodsCache=[old,next];
  assert.match(ctx._annualRosterSummaryHtml(rows()),/前往確認/);
  const [item]=ctx._annualClassificationItems(2027,rows());
  assert.equal(item.name,'測試會員');
  assert.equal(item.record.id,'f2027');
  ctx.financeRecords=[{...finance,status:'void'},pastFinance];
  assert.equal(ctx._annualClassificationItems(2027,rows())[0].record,null);
  ctx.financeRecords=[finance,pastFinance];
  await assert.rejects(ctx._saveAnnualClassification({...item,allowed:false},'annual_senior'),/無法確認/);
  await assert.rejects(ctx._saveAnnualClassification(item,''),/無法確認/);
  await ctx._saveAnnualClassification(item,'annual_senior');
  assert.equal(ctx._annualRosterStats(rows()).senior,1);
  assert.equal(ctx._annualRosterStats(rows()).unclassified,0);
  assert.doesNotMatch(ctx._annualRosterSummaryHtml(rows()),/前往確認/);
  assert.equal((await read('financialRecords','f2027')).amount,2000);
  assert.equal((await read('financialRecords','f2027')).membershipPlan,'annual_senior');
  assert.equal((await read('membershipPeriods','p2027')).membershipPlan,'annual_senior');
  assert.deepEqual(await read('membershipPeriods','p2026'),old);
  assert.deepEqual(await read('financialRecords','f2026'),pastFinance);
  const audit=await db.collection('membershipPeriodAuditLogs').get();
  assert.equal(audit.size,1);
  console.log('annual renewal display and classification tests passed');
}
test().catch(error=>{console.error(error);process.exitCode=1;});
