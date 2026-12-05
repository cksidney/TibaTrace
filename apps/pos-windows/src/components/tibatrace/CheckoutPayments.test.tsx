import {act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {DurableActionJournal,type OfflineAction} from '@dawatrace/shared/dispensing/index.js';
import {CheckoutPayments} from './CheckoutPayments.js';
import {PaymentPanel} from './PaymentPanel.js';
let container:HTMLDivElement; let root:Root;
beforeEach(()=>{vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);container=document.createElement('div');document.body.append(container);root=createRoot(container);});
afterEach(()=>{act(()=>root.unmount());container.remove();vi.unstubAllGlobals();});
const snapshot={source_id:'sale-1',amount_due:'1000.00',currency:'KES',intent:null,fiscal:{status:'NOT_DUE',receipt:null,message:''},methods:[{type:'CASH',label:'Cash',available:true,blocker:''},{type:'CARD',label:'Card · terminal approval',available:true,blocker:''},{type:'MPESA',label:'M-PESA',available:false,blocker:'Daraja API setup required'}]};
function button(name:string){const b=Array.from(container.querySelectorAll('button')).find(b=>b.textContent===name);if(!b)throw Error('Missing '+name);return b;}
function input(label:string,value:string){const element=Array.from(container.querySelectorAll('label')).find(l=>l.textContent?.startsWith(label))?.querySelector('input');if(!element)throw Error('Missing '+label);act(()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(element,value);element.dispatchEvent(new Event('input',{bubbles:true}));});}
async function journal(){let entries:readonly OfflineAction[]=[];const j=new DurableActionJournal({read:async()=>entries,write:async v=>{entries=v;},clear:async()=>{entries=[];}});await j.initialise();return j;}
it('releases the old submit latch after a definite refusal without remounting',async()=>{let finish!:()=>void;const done=new Promise<void>(r=>{finish=r;});const submit=vi.fn(()=>done);await act(async()=>root.render(<PaymentPanel paymentState="PENDING" amountDue="1000" amountSettled="0" canTakePayment={true} blockedReason="" busy={false} onTakePayment={submit}/>));act(()=>button('Take payment').click());expect(button('Take payment').disabled).toBe(true);await act(async()=>finish());expect(button('Take payment').disabled).toBe(false);});
it('retains rejected payment input and allows correction and retry',async()=>{const j=await journal();const writes:Record<string,unknown>[]=[];const fetcher=vi.fn<typeof fetch>(async(_p,init)=>{if(init?.method==='POST'){writes.push(JSON.parse(String(init.body)));return new Response(JSON.stringify({detail:'Card reference refused'}),{status:400});}return new Response(JSON.stringify(snapshot));});await act(async()=>root.render(<CheckoutPayments apiFetch={fetcher} path="/api/pos/retail/transactions/sale-1/checkout/" sourceId="sale-1" deviceId="till-1" journal={j} onChanged={async()=>{}}/>));input('Amount to settle','400');await act(async()=>button('Confirm payment').click());expect(writes[0]?.amount).toBe('400');expect(j.entries[0]?.state).toBe('REJECTED');expect(button('Confirm payment').disabled).toBe(false);expect(container.textContent).toContain('Card reference refused');});
it('initiates a tenant-integrated card terminal without asking for card data or a manual reference',async()=>{const j=await journal();const writes:Record<string,unknown>[]=[];const integratedSnapshot={...snapshot,methods:snapshot.methods.map(m=>m.type==='CARD'?{...m,label:'Card · Acquirer',integration_mode:'INTEGRATED',integration_status:'READY',provider_code:'ACQUIRER'}:m)};const fetcher=vi.fn<typeof fetch>(async(_p,init)=>{if(init?.method==='POST'){writes.push(JSON.parse(String(init.body)));return new Response(JSON.stringify(integratedSnapshot));}return new Response(JSON.stringify(integratedSnapshot));});await act(async()=>root.render(<CheckoutPayments apiFetch={fetcher} path="/api/pos/retail/transactions/sale-1/checkout/" sourceId="sale-1" deviceId="till-1" journal={j} onChanged={async()=>{}}/>));act(()=>button('Card · Acquirer').click());expect(container.textContent).not.toContain('Terminal approval reference');await act(async()=>button('Request Card · Acquirer payment').click());expect(writes[0]?.operation).toBe('initiate');expect(writes[0]?.tender_type).toBe('CARD');expect(j.entries[0]?.state).toBe('CONFIRMED');expect(container.textContent).toContain('request is not a payment');});
it('records an unknown outcome and prevents another collection',async()=>{const j=await journal();const fetcher=vi.fn<typeof fetch>(async(_p,init)=>{if(init?.method==='POST')throw Error('network');return new Response(JSON.stringify(snapshot));});await act(async()=>root.render(<CheckoutPayments apiFetch={fetcher} path="/api/pos/retail/transactions/sale-1/checkout/" sourceId="sale-1" deviceId="till-1" journal={j} onChanged={async()=>{}}/>));await act(async()=>button('Confirm payment').click());expect(j.entries[0]?.state).toBe('NEEDS_RECONCILIATION');expect(button('Confirm payment').disabled).toBe(true);expect(container.textContent).toContain('Check original payment');expect(button('M-PESA').disabled).toBe(true);});
it('never posts a payment without secure recovery storage',async()=>{const fetcher=vi.fn<typeof fetch>(async()=>new Response(JSON.stringify(snapshot)));await act(async()=>root.render(<CheckoutPayments apiFetch={fetcher} path="/checkout/" sourceId="sale" deviceId="till" journal={null} onChanged={async()=>{}}/>));await act(async()=>button('Confirm payment').click());expect(fetcher).toHaveBeenCalledTimes(1);expect(container.textContent).toContain('Secure payment recovery is unavailable');});

it('does not claim payment or offer fiscal issuance for a zero balance with no settlement',async()=>{
  const fetcher=vi.fn<typeof fetch>(async()=>new Response(JSON.stringify({...snapshot,amount_due:'0.00'})));
  await act(async()=>root.render(<CheckoutPayments apiFetch={fetcher} path="/checkout/" sourceId="sale" deviceId="till" journal={null} onChanged={async()=>{}}/>));
  expect(container.textContent).toContain('No amount to collect');
  expect(container.textContent).not.toContain('Payment settled');
  expect(container.textContent).not.toContain('Check / issue VSCU receipt');
});
it('does not label a legacy zero-value intent as collected money',async()=>{
  const fetcher=vi.fn<typeof fetch>(async()=>new Response(JSON.stringify({...snapshot,amount_due:'0.00',intent:{status:'SETTLED',amount_remaining:'0.00',effective_settled:'0.00',tenders:[]}})));
  await act(async()=>root.render(<CheckoutPayments apiFetch={fetcher} path="/checkout/" sourceId="sale" deviceId="till" journal={null} onChanged={async()=>{}}/>));
  expect(container.textContent).toContain('No amount to collect');
  expect(container.textContent).not.toContain('Payment settled');
});
it('shows paid confirmation only for positive settled ledger evidence',async()=>{
  const fetcher=vi.fn<typeof fetch>(async()=>new Response(JSON.stringify({...snapshot,intent:{status:'SETTLED',amount_remaining:'0.00',effective_settled:'1000.00',tenders:[]}})));
  await act(async()=>root.render(<CheckoutPayments apiFetch={fetcher} path="/checkout/" sourceId="sale" deviceId="till" journal={null} onChanged={async()=>{}}/>));
  expect(container.textContent).toContain('Payment settled');
  expect(container.textContent).toContain('Check / issue VSCU receipt');
});

it('keeps a fully allocated provider request out of the amount available for another collection',async()=>{
  const fetcher=vi.fn<typeof fetch>(async()=>new Response(JSON.stringify({...snapshot,intent:{status:'OPEN',amount_remaining:'1000.00',amount_unallocated:'0.00',effective_settled:'0.00',tenders:[{id:'pending-card',command_key:'original',tender_type:'CARD',status:'PENDING',allocated_amount:'1000.00',effective_settled:'0.00',cash_received:null,change_due:null,external_reference:''}]}})));
  await act(async()=>root.render(<CheckoutPayments apiFetch={fetcher} path="/checkout/" sourceId="sale" deviceId="till" journal={null} onChanged={async()=>{}}/>));
  expect(container.textContent).toContain('Provider confirmation pending');
  expect(container.textContent).not.toContain('Confirm payment');
  expect(button('Check provider status').disabled).toBe(false);
});


it('requires reconciliation after a checkout timeout response', async () => {
  const j = await journal();
  const path = '/api/pos/retail/transactions/sale-1/checkout/';
  const fetcher = vi.fn<typeof fetch>(async (_url, init) => init?.method === 'POST'
    ? new Response('{}', { status: 408 })
    : new Response(JSON.stringify(snapshot)));
  await act(async () => root.render(<CheckoutPayments apiFetch={fetcher} path={path}
    sourceId="sale-1" deviceId="till-1" journal={j} onChanged={async () => {}} />));
  await act(async () => button('Confirm payment').click());
  expect(j.entries[0]?.state).toBe('NEEDS_RECONCILIATION');
  expect(button('Confirm payment').disabled).toBe(true);
  expect(button('Check original payment')).toBeTruthy();
});
