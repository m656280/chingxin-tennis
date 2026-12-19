'use strict';

// Run the actual export buttons and Callable against a read-only in-memory data set.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ui = fs.readFileSync(require.resolve('../index.html'), 'utf8');
const server = fs.readFileSync(require.resolve('./index.js'), 'utf8');
function fn(source, name) {
  const start = source.indexOf('function ' + name + '(');
  assert(start >= 0, name);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}
const usersCache = {};
const periods = [];
function add(uid, year, plan, status = 'active') {
  usersCache[uid] = {realName: uid.startsWith('a') ? '同名' : uid, status:'approved'};
  periods.push({id: uid + year, memberUid:uid, membershipYear:year,
    membershipType:plan === 'monthly' ? 'monthly' : 'annual', membershipPlan:plan,
    startDate:year+'-01-01', expiryDate:year+'-12-31', status});
}
add('a1', 2026, 'annual_standard');
add('舊會員', 2026, 'monthly');
add('a1', 2027, 'annual_standard');
add('a2', '2027', 'annual_senior');
add('月費', 2027, 'monthly');
add('月費', 2027, 'monthly');
add('待確認', 2027, 'annual_unclassified');
add('離會', 2027, 'annual_standard', 'resigned');
add('撤銷', 2027, 'annual_standard', 'revoked');
add('a1', 2028, 'annual_senior', 'scheduled');
let role = 'owner';
const backend = {
  exports:{}, onCall:(_, handler) => handler, HttpsError:Error,
  ADMIN_ROLES:new Set(['owner','admin']),
  getAuthenticatedMember:async request => {
    if (!request.auth) throw new Error('unauthenticated');
    return {member:{role:role === 'blocked admin' ? 'admin' : role,
      status:role === 'blocked admin' ? 'blocked' : 'approved'}};
  },
  taipeiDateString:() => '2027-06-01',
  bookingDb:{
    collection:name => ({
      doc:id => id,
      where:(field, op, values) => {
        assert.equal(name, 'membershipPeriods');
        assert.equal(op, 'in');
        return {get:async () => ({docs:periods.filter(p => values.includes(p[field]))
          .map(p => ({id:p.id, data:() => p}))})};
      },
    }),
    getAll:async (...ids) => ids.map(id => ({id,exists:true,data:() => usersCache[id]})),
  },
};
vm.runInNewContext(['cleanString','membershipPlanLabel','isEligibleMember']
  .map(name => fn(server, name)).join('\n') + '\n' +
  server.slice(server.indexOf('function annualRosterExportStatus('),
    server.indexOf('exports.requestMemberReapproval =')), backend);
const invoke = backend.exports.getAnnualMemberRosterExport;
let pdf, csv, message, download, share, clipboard;
const elements = new Map();
const document = {
  open(){}, write(value){pdf=value;}, close(){},
  getElementById:id => elements.get(id),
  createElement:tag => ({
    style:{},
    click(){download={href:this.href, filename:this.download};},
    remove(){ elements.delete(this.id); this.parentNode=null; },
    set innerHTML(html) {
      for (const [,id] of html.matchAll(/<button id="([^"]+)"/g)) {
        elements.set(id, document.createElement('button'));
      }
    },
  }),
  body:{
    appendChild(el){if(el.id)elements.set(el.id,el);el.parentNode=this;},
    removeChild(el){el.remove();},
  },
};
const context = {
  Date:class extends Date {
    constructor(...args) { super(...(args.length ? args : [2027, 5, 1])); }
  },
  usersCache, financeRecords:[], membershipPeriodsLoaded:true,
  membershipPeriodsCache:periods, membershipYearDecisionsCache:[],
  _memberSearch:'', _annualRosterPlanFilter:'', _annualRosterStatusFilter:'',
  _annualRosterYear:2027, isAdminLike:() => ['owner','admin'].includes(role),
  navigator:{userAgent:'iPhone Line/14.0', canShare:({files}) => !!files.length,
    share:async value => {share=value;}, clipboard:{writeText:async text => {clipboard=text;}}},
  Blob, File, console, setTimeout:fn => fn(),
  URL:{createObjectURL:() => 'blob:local-test', revokeObjectURL(){}},
  window:{open(){assert.fail('LINE must not require a popup');}},
  document, showToast:text => {message=text;},
  _callBookingFunction:async (name, data) => {
    assert.equal(name, 'getAnnualMemberRosterExport');
    const result = await invoke({auth:{uid:'test-admin'},data});
    assert(!JSON.stringify(result.rows).includes('memberUid'));
    return {data:result};
  },
};
vm.runInNewContext(['_memberExistedByYear','_membershipDateKey','_effectiveAnnualPeriod','_confirmedAnnualRenewal',
  '_annualRosterStatus','_annualRosterPaymentRecords','_buildAnnualRosterRows',
  '_annualRosterStats','_matchesRosterPlan','_annualRosterFilteredRows',
  '_fetchAnnualRosterExportData','exportMemberRosterPDF','exportMemberRosterExcel',
  '_runRosterExportCSV','_runRosterExportPDF','_buildMemberRosterPDFHtml','_deliverCSVExport',
  '_showExportSheet','_closeExportSheet','_annualRosterTableHtml']
  .map(name => fn(ui, name)).join('\n'), context);
const showSheet = context._showExportSheet;
context._showExportSheet = (...args) => {csv=args[0]; showSheet(...args);};

async function test() {
  await context.exportMemberRosterExcel();
  assert(csv.startsWith('\ufeff'));
  document.getElementById('_expDownloadBtn').onclick();
  assert.equal(download.href, 'blob:local-test');
  assert.match(download.filename, /2027.*\.csv$/);
  document.getElementById('_expShareBtn').onclick();
  assert.equal(share.files[0].name, download.filename);
  assert.equal((await share.files[0].text()).replace(/^\ufeff/, ''), csv.slice(1));
  context.navigator.canShare = () => false;
  await context.exportMemberRosterExcel();
  document.getElementById('_expShareBtn').onclick();
  assert.equal(share.text, csv);
  assert.equal(share.files, undefined);
  await context.exportMemberRosterExcel();
  document.getElementById('_expCopyBtn').onclick();
  assert.equal(clipboard, csv.slice(1));
  assert(csv.includes('總人數,4 人'));
  for (const plan of ['一般年費','銀爸銀媽','月費','年費會員（待分類）']) {
    assert.equal(csv.split(','+plan+',').length, 2);
  }
  await context.exportMemberRosterPDF();
  assert(pdf.includes('總人數：4 人'));
  assert(!pdf.includes('離會'));
  assert(pdf.includes('年費會員（待分類）'));
  const pdfContext = {
    Blob, File, URL:context.URL, navigator:context.navigator,
    setTimeout:context.setTimeout, alert:msg => assert.fail(msg),
    document:{...document,title:'2027 年度會員名冊', getElementById:() => ({}),
      querySelector:() => ({}), createElement:tag => tag === 'canvas' ?
        {getContext:() => ({fillRect(){},drawImage(){}}),toDataURL:() => 'data:image/jpeg,test'} :
        document.createElement(tag)},
    html2canvas:async () => ({width:210,height:400}),
    window:{html2canvas:true,jspdf:{jsPDF:class {
      addPage(){} addImage(){}
      output(){return new Blob(['mock PDF'],{type:'application/pdf'});}
    }}},
  };
  vm.runInNewContext(pdf.match(/<script>([\s\S]*?)<\/script>/)[1], pdfContext);
  context.navigator.canShare = () => true;
  await pdfContext._doSharePDF();
  assert.equal(share.files[0].name, '2027_年度會員名冊.pdf');
  context.navigator.canShare = () => false;
  await pdfContext._doSharePDF();
  assert.equal(download.filename, '2027_年度會員名冊.pdf');
  role = 'admin';
  context._memberSearch = '同名';
  context._annualRosterPlanFilter = 'annual_senior';
  const pending = context.exportMemberRosterExcel();
  context._annualRosterYear = 2026;
  context._annualRosterPlanFilter = 'annual';
  await pending;
  assert(csv.includes('2027 年度') && csv.includes('同名,銀爸銀媽') && csv.includes('總人數,1 人'));
  await context.exportMemberRosterExcel();
  assert(csv.includes('2026 年度') && csv.includes('總人數,1 人') && !csv.includes('銀爸銀媽'));
  context._annualRosterPlanFilter = context._memberSearch = '';
  context._annualRosterYear = 2027;
  for (const [status,name] of [['pending','舊會員'],['resigned','離會']]) {
    context._annualRosterStatusFilter = status;
    await context.exportMemberRosterExcel();
    assert(csv.includes(name) && csv.includes('總人數,1 人'));
  }
  context._annualRosterStatusFilter = '';
  context._annualRosterYear = 2028;
  await context.exportMemberRosterPDF();
  assert(pdf.includes('2028 年度') && pdf.includes('已繳費・待生效'));
  for(let i=0;i<22;i++) add('分頁測試'+String(i).padStart(2,'0'), 2028, 'monthly');
  Object.assign(context,{ANNUAL_ROSTER_PAGE_SIZE:10,_annualRosterPage:2,_esc:String});
  const secondPage = context._annualRosterTableHtml();
  assert.equal((secondPage.match(/class="annualRosterTableRow"/g)||[]).length,10);
  assert.match(secondPage,/第 2 頁／共 3 頁/);
  await context.exportMemberRosterExcel();
  assert(csv.includes('總人數,23 人'));
  for(let i=0;i<22;i++) assert(csv.includes('分頁測試'+String(i).padStart(2,'0')));
  await context.exportMemberRosterPDF();
  assert.equal((pdf.match(/<tbody>([\s\S]*?)<\/tbody>/)[1].match(/<tr>/g)||[]).length,23);
  for (role of ['member','coach','']) {
    csv = pdf = null;
    await context.exportMemberRosterExcel();
    await context.exportMemberRosterPDF();
    assert(!csv && !pdf && message.includes('僅管理員'));
    await assert.rejects(invoke({auth:{uid:'test'},data:{membershipYear:2027}}), /permission-denied/);
  }
  role = 'blocked admin';
  await assert.rejects(invoke({auth:{uid:'test'},data:{membershipYear:2027}}), /permission-denied/);
  await assert.rejects(invoke({data:{membershipYear:2027}}), /unauthenticated/);
  console.log('annual roster export tests passed');
}
test().catch(error => { console.error(error); process.exitCode = 1; });
