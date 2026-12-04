const assert=require('assert');const fs=require('fs');const cp=require('child_process');
global.PDFLib=require('/opt/oai-docgen/node_modules/pdf-lib');require('../web/calc.js');require('../web/util.js');const D=require('../web/doc.js');
const c=global.TCS.calc.calcQuote({route:{kmLoaded:86},pricing:{callout:450,perKm:18,loading:350,toll:120,vatEnabled:true,vatRate:15}});
const base={quoteNo:'TCS-Q-2026-0001',status:'Sent',customer:{name:'Test Customer'},vehicle:{make:'Toyota'},route:{pickup:'Vanderbijlpark',destination:'Johannesburg'},lines:c.lines,totals:c,company:{name:'TCS Towing',bank:{bankName:'Example Bank',accountNumber:'1234567890',accountName:'TCS',branchCode:'250655',paymentReference:'Q-REF-01'}}};
(async()=>{
  const cases=[
    ['simple',[],['Vehicle Recovery &amp; Transport Service'],['Distance charge','Call-out fee','86 km']],
    ['detailed',[],['Distance charge','Call-out fee','86 km'],['Vehicle Recovery &amp; Transport Service']],
    ['custom',['callout'],['Call-out fee','Other transport services / adjustments'],['86 km','Distance charge']]
  ];
  for(const [mode,visible,yes,no] of cases){
    const q={...base,display:{mode,visibleCharges:visible}};const h=D.html(q);
    for(const x of yes) assert(h.includes(x),mode+' missing '+x);
    for(const x of no) assert(!h.includes(x),mode+' leaked '+x);
    assert(h.includes('R2,838.20'),'total changed');
    const pdf=await D.pdf(q);const file='/mnt/data/tcs_work/'+mode+'.pdf';fs.writeFileSync(file,pdf);
    const txt=cp.execFileSync('pdftotext',['-layout',file,'-'],{encoding:'utf8'});
    for(const x of yes) assert(txt.includes(x.replaceAll('&amp;', '&')),mode+' PDF missing '+x);
    for(const x of no) assert(!txt.includes(x.replaceAll('&amp;', '&')),mode+' PDF leaked '+x);
    assert(txt.includes('2,838.20'),mode+' PDF total changed');
    assert(txt.includes('Q-REF-01'),'bank payment reference missing');
    console.log('PASS',mode,'HTML and PDF');
  }
  const publicQuote={...base,company:{name:'TCS Towing'},display:{mode:'simple'}};
  assert(!D.html(publicQuote).includes('1234567890'));
  console.log('PASS public HTML has no bank data');
})().catch(e=>{console.error(e);process.exit(1)});
