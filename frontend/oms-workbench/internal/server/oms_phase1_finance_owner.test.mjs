import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const owner=readFileSync(new URL('./oms_phase1_finance_owner.js',import.meta.url),'utf8');
const shell=readFileSync(new URL('./oms_phase1.js',import.meta.url),'utf8');
const local=readFileSync(new URL('./oms_phase1_internal.js',import.meta.url),'utf8');
const server=readFileSync(new URL('./server.go',import.meta.url),'utf8');
const styles=readFileSync(new URL('./oms_phase1.css',import.meta.url),'utf8');

test('formal finance owner replaces browser-local finance when assembled',()=>{
  assert.match(local,/const ownerFinance=Boolean\(ownerAPI\?\.app\?\.\('internal-finance-requests'\)\)/);
  assert.match(local,/if\(!ownerFinance\)renderFinance\(\)/);
  assert.match(server,/oms-phase1-finance-owner\.js\?v=20261204\.1/);
});

test('multi-invoice drafts start with one line and can return to single mode without losing reversible input',()=>{
  for(const marker of [
    'stashed_lines:[]',
    'next.stashed_lines=extra',
    'next.lines=next.lines.slice(0,1)',
    'next.lines.push(...stashed)',
    '已保存的多项明细需要保留审计，不能切换为单项发票',
    'oms-v1__reimbursement-line-heading',
    'oms-v1__reimbursement-line-fields',
  ])assert.ok(owner.includes(marker),`missing reversible mode marker ${marker}`);
  assert.doesNotMatch(owner,/stashed\.length\?stashed:\[emptyReimbursementLine\(1\)\]/);
  assert.match(owner,/next\.entry_mode==='multiple'&&next\.save_mode==='submit'&&next\.lines\.length<2/);
  assert.ok(styles.includes('grid-template-columns:minmax(0,1.35fr) minmax(140px,.62fr) minmax(170px,.78fr)'),'detail name, amount and date must share one horizontal row');
  assert.ok(styles.includes('border-top:1px dashed #d8dfdb;border-radius:0;background:transparent'),'invoice workspace must follow the detail fields without nested card chrome');
  assert.match(server,/oms-phase1\.css\?v=20261204\.1/);
});

test('reimbursement requests support one request-local invoice per detail line',()=>{
  for(const marker of [
    '单项发票',
    '多项发票',
    '报销内容 *',
    '明细名称（选填）',
    "'内容'+(index+1)",
    '本条明细只关联一张发票',
    'invoice_entry_mode:next.entry_mode',
    'invoices,evidence:[]',
    'line_id:line.id',
    "application:'invoice-recognition'",
    '每条报销明细都必须关联一张包含原文件的发票',
    '申请总额由全部明细自动合计',
    'duplicateInvoiceLabels',
    '修改／更换冲突发票',
    '系统已停止整张申请提交',
    'const positiveMinor=',
    'sum+positiveMinor(line.amount)',
    'total+=positiveMinor',
    'hasCompleteReimbursementEvidence',
    'lines.every(line=>invoices.some',
  ])assert.ok(owner.includes(marker),`missing multi-invoice reimbursement marker ${marker}`);
  assert.match(owner,/next\.entry_mode==='multiple'&&next\.save_mode==='submit'&&next\.lines\.length<2/);
  assert.match(owner,/invoiceAmount!==amountMinor/);
  assert.match(owner,/details\.invoices\.some\(invoice=>!invoice\.evidence\?\.length\)/);
});

test('new reimbursement and payment requests offer manual or recognized invoice entry',()=>{
  for(const marker of [
    '发票优先录入',
    '上传发票，自动填写基本信息',
    '直接录入',
    '上传并识别',
    'OMSInvoiceRecognitionBridge',
    "invoice_mode:'recognition'",
    "invoiceMode==='recognition'",
    "purpose:'invoice'",
    'invoice={code:',
    'invoiceEntryMarkup(draft||{},recognized,type)',
    'openEditor(item,type,next,proposal)',
    'recognizeForFinance',
  ])assert.ok(owner.includes(marker),`missing payment invoice marker ${marker}`);
  assert.ok(owner.includes('申请金额必须与已确认发票价税合计一致'));
  assert.ok(owner.includes('请填写发票号码'));
  assert.ok(owner.includes('发票代码（选填）'));
  assert.ok(owner.indexOf('发票号码 *')<owner.indexOf('发票代码（选填）'));
  assert.doesNotMatch(owner,/发票代码 \*/);
  assert.ok(owner.includes("requestLabel=reimbursement?'报销':'付款'"));
  assert.doesNotMatch(owner,/paymentInvoiceMode/);
  assert.ok(owner.includes('发票优先录入'));
  assert.ok(owner.includes('上传发票并识别'));
  assert.ok(owner.includes('oms-v1__finance-invoice-primary'));
  assert.ok(owner.includes("querySelectorAll('[data-finance-recognize]')"));
  assert.ok(owner.indexOf('invoiceEntryMarkup(draft||{},recognized,type)')<owner.indexOf("field(copy+' *'"),'invoice entry must appear before basic information');
});

test('uploaded reimbursement invoices use the strict finance Evidence contract',()=>{
  assert.match(owner,/function financeEvidenceRef\(ref\)/);
  assert.match(owner,/sha256:String\(ref\?\.content_sha256\|\|ref\?\.sha256\|\|''\)\.replace/);
  assert.match(owner,/refs\.map\(financeEvidenceRef\)/);
  assert.match(owner,/class="oms-v1__category-row"/);
  assert.doesNotMatch(owner,/name="enabled_'\+item\.id\+'"[^>]*> 启用/);
});

test('finance owner covers revisioned requests, payment, independent exports and categories',()=>{
  for(const marker of [
    '/api/v1/finance-requests',
    '/api/v1/finance-payments/batch',
    '/sensitive-account?purpose=',
    '/api/v1/finance-request-exports',
    '/api/v1/finance-request-sensitive-exports',
    '/api/v1/expense-categories',
    'missing_evidence_acknowledged',
    'expected_revision',
    'payment_unknown_count',
    'operator_subject_id',
    'details?.attribution?.department',
    'details?.attribution?.contract',
    'amount_',
    'date_',
  ])assert.ok(owner.includes(marker),`missing ${marker}`);
});

function renderFinanceDetail(details,requestType='reimbursement'){
  let html='';
  const status={textContent:''};
  const fileActions=[];
  const root={
    dataset:{},
    querySelectorAll:()=>[],
    querySelector:selector=>selector==='[data-finance-evidence-status]'?(html.includes('data-finance-evidence-status')?status:null):selector.startsWith('[data-internal-')?{}:null,
    dispatchEvent:event=>{html=event.detail.body},
  };
  const dialogBody={querySelectorAll:selector=>fileActions.filter(button=>'['+button.action+']'===selector)};
  const opened=[];
  const context={
    document:{querySelector:()=>root},
    Error,
    CustomEvent:class{constructor(type,{detail}){this.type=type;this.detail=detail}},
    OMSPhase1OwnerAPI:{app:()=>true},
    OMSInternalModel:{money:value=>String(value)},
    safeText:value=>String(value??'').replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;'),
    openEvidencePreview:async ref=>{opened.push(['preview',ref.file_id,Number(ref.version)])},
    downloadEvidence:async(ref,target)=>{
      opened.push(['download',ref.file_id,Number(ref.version)]);
      if(ref.file_id==='forbidden-file')throw new Error('当前账号没有附件下载权限');
      target.textContent='已触发下载';
    },
    dialogBody,
    fixture:{id:'request',title:'费用申请',request_type:requestType,status:'payable',revision:2,amount_minor:100,details},
    queueMicrotask:callback=>callback(),
  };
  const helpers=shell.slice(shell.indexOf('  function previewableEvidenceName('),shell.indexOf('  function wireEvidenceManager('));
  runInNewContext(helpers+`
    globalThis.OMSPhase1EvidenceBridge={
      attachmentMarkup:evidenceMarkup,
      bindAttachmentActions:(refs,status)=>{
        scanButtons();
        bindEvidenceDownloads(refs,status);
      }
    };
  `,context);
  context.scanButtons=()=>{
    for(const match of html.matchAll(/<button type="button" (data-oms-v1-evidence-preview|data-oms-v1-evidence-download) data-file-id="([^"]+)" data-version="([^"]+)" data-display-name="([^"]+)">([^<]+)<\/button>/g)){
      const [,action,fileId,version,displayName,label]=match;
      fileActions.push({
        action,label,dataset:{fileId,version,displayName},
        addEventListener(_event,handler){this.handler=handler},
        click(){return this.handler()},
      });
    }
  };
  runInNewContext(owner.replace('  void load();','  openDetail(fixture);'),context);
  return {html,fileActions,opened,status};
}

test('finance details open and download exact versions for API invoices and per-line invoices',async()=>{
  const details={
    lines:[
      {id:'line-api',purpose:'API 差旅',invoice:{number:'011',issuer_name:'销售方 A'},evidence:[{file_id:'api-file',version:2,purpose:'invoice'}]},
      {id:'line-multiple',purpose:'多项录入'},
      {id:'line-no-file',purpose:'无附件'},
    ],
    invoices:[{line_id:'line-multiple',snapshot:{number:'022',issuer_name:'销售方 B'},evidence:[{file_id:'manual-file',version:4,purpose:'invoice'}]}],
  };
  const {html,fileActions,opened}=renderFinanceDetail(details);
  assert.match(html,/API 差旅[^<]*发票 011.*api-file.*多项录入[^<]*发票 022.*manual-file.*无附件/);
  assert.deepEqual(fileActions.map(button=>button.label),['查看发票','下载发票','查看发票','下载发票']);
  await fileActions[0].click();
  await fileActions[3].click();
  assert.deepEqual(opened,[['preview','api-file',2],['download','manual-file',4]]);
});

test('finance payment details preserve request attachments and surface download denial',async()=>{
  const {html,fileActions,opened,status}=renderFinanceDetail({
    lines:[{id:'line',purpose:'付款明细'}],
    evidence:[{file_id:'forbidden-file',version:3,purpose:'supporting-document'}],
  },'payment');
  assert.match(html,/申请附件/);
  assert.deepEqual(fileActions.map(button=>button.label),['查看附件','下载附件']);
  await fileActions[1].click();
  assert.deepEqual(opened,[['download','forbidden-file',3]]);
  assert.match(status.textContent,/没有附件下载权限/);
  assert.equal(fileActions[1].disabled,false);
  assert.equal(renderFinanceDetail({lines:[{id:'line',purpose:'空草稿'}]}).fileActions.length,0);
});

test('finance operator ids resolve through current organization IAM names',()=>{
  for(const marker of [
    '/api/v1/admin/subjects',
    'actors:new Map()',
    'const actorLabel=',
    "operator=item.deletion?.actor_subject_id||item.payments?.at(-1)?.operator_subject_id||item.applicant_subject_id",
    'safe(actorLabel(value.operator_subject_id))',
    "actorLabel(item.deletion?.actor_subject_id||item.payments?.at(-1)?.operator_subject_id||item.applicant_subject_id)",
  ])assert.ok(owner.includes(marker),`missing ${marker}`);
  assert.ok(owner.includes("return displayName||'账号 '+id.slice(0,8)"),'unknown operators must not expose a full subject id');
});

test('finance batch selection follows the request lifecycle instead of disabling every draft',()=>{
  for(const marker of [
    'const paymentSelectable=',
    'const submitSelectable=',
    'const batchKind=',
    'const selectedBatchKind=',
    'const selectionReason=',
    'data-finance-owner-kind',
    'data-finance-owner-submit',
    'data-submit-single-request',
    'function openSubmit(items)',
    "selectedBatchKind()==='submit'?openSubmit(items):openPayment(items)",
    "missing_evidence_acknowledged:item.request_type==='payment'&&!hasEvidence(item)",
    "action.textContent=active==='submit'?'进入待支付':active==='payment'?'确认已支付':'选择后操作'",
    '确认进入待支付',
    'hasEnteredPayable',
    'isRevisionConflict',
    '申请已被更新，请关闭窗口并重新确认',
  ])assert.ok(owner.includes(marker),`missing lifecycle batch marker ${marker}`);
  assert.doesNotMatch(owner,/const selectable=/);
  assert.doesNotMatch(owner,/selectable\(item\)/);
});

test('strong invoice duplicates block submission and identify the occupying request',()=>{
  for(const marker of [
    'const duplicateIDs=',
    'const duplicateConflict=',
    'const duplicateSummary=',
    'conflictTargets:new Map()',
    'hydrateConflictTargets',
    'data-finance-owner-conflict',
    'data-open-duplicate-request',
    '查看占用申请',
    '当前发票不能再次提交',
    '这张发票已经使用过',
    '不能覆盖或再次提交',
    '修改／更换冲突发票',
    'openDuplicateResolution',
    "error?.code==='INVOICE_STRONG_DUPLICATE'",
    'error?.data?.matched_request_ids',
    "&&!duplicateConflict(item)",
  ])assert.ok(owner.includes(marker),`missing duplicate blocker marker ${marker}`);
  assert.ok(shell.includes('error.data=data'),'Owner API errors must preserve structured conflict references');
});

test('audited deletion covers reimbursement and payment requests before actual funds',()=>{
  for(const marker of [
    "method:'DELETE'",
    'data-finance-owner-delete',
    'data-delete-request',
    '删除当前草稿',
    'function openDelete(item)',
    '删除原因 *',
    'expected_revision:item.revision',
    "confirmation:'DELETE'",
    '/api/v1/finance-requests?include_deleted=true',
    "status==='deleted'?deleted",
    '删除原因：',
    '已经实际付款或付款结果未知的申请不能删除',
  ])assert.ok(owner.includes(marker),`missing audited request deletion marker ${marker}`);
});
