const $=id=>document.getElementById(id);
const dollars=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(cents/100);
function refresh(){
  const count=Number($('seats').value), budget=Number($('budget').value)*100;
  const r=evaluate(rules,count,budget);
  $('size').textContent=count+(count===1?' person':' people');
  $('money').textContent=dollars(budget);
  $('plan').textContent=r.label;
  $('price').firstChild.nodeValue=dollars(r.totalCents)+' ';
  $('fit').textContent=r.fits?'Within budget':'Over budget';
  $('difference').textContent=r.remainingCents===0?'Exact fit':dollars(Math.abs(r.remainingCents))+(r.fits?' left':' over');
  $('plan').closest('.quote').classList.toggle('over',!r.fits);
  if(count===rules.bands.at(-1).to) $('scenario').textContent='Above '+count+' seats, a new quote is needed.';
  else {
    const next=evaluate(rules,count+1,budget);
    if(r.fits&&!next.fits) $('scenario').textContent='One more seat would put you '+dollars(-next.remainingCents)+' over budget.';
    else if(!r.fits){
      let affordable=count-1;
      while(affordable>0&&!evaluate(rules,affordable,budget).fits) affordable--;
      $('scenario').textContent=affordable?'Your budget covers up to '+affordable+(affordable===1?' seat.':' seats.'):'No plan fits this budget.';
    } else $('scenario').textContent='At '+(count+1)+' seats, '+next.label+' would cost '+dollars(next.totalCents)+' per month.';
  }
}
const sample={ask:'1',id:'example_17',mode:'read',goal:'Show the public monthly pricing rules.'};
function wire(showRules){
  $('request-tab').setAttribute('aria-pressed',String(!showRules));
  $('rules-tab').setAttribute('aria-pressed',String(showRules));
  $('wire-code').textContent=showRules
    ? JSON.stringify({'https://enso.bot/ask/local/1':rules},null,2)
    :'POST /plans/ask\n'+JSON.stringify(sample,null,2);
  $('wire-code').scrollTop=0;
}
$('seats').addEventListener('input',refresh);
$('budget').addEventListener('input',refresh);
$('reset').addEventListener('click',()=>{$('seats').value=12;$('budget').value=250;refresh();wire(false);});
$('request-tab').addEventListener('click',()=>wire(false));
$('rules-tab').addEventListener('click',()=>wire(true));
refresh();wire(false);
