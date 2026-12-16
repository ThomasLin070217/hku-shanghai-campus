/** Avoid redundant DOM mutations, especially in live regions. */
export function setText(el:Element,text:string){if(el.textContent!==text)el.textContent=text;}
export function setHidden(el:HTMLElement,value:boolean){if(el.hidden!==value)el.hidden=value;}
/**
 * HTML-escape any value that is interpolated into a template string.
 *
 * The project builds most panels with `innerHTML`; every externally-owned string
 * (entity names, clue copy, item labels, archive text) must pass through here.
 * Kept dependency-free on purpose: the escaping contract is tiny and auditable.
 */
const ENTITIES:Record<string,string>={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
export function escapeHtml(value:unknown){return String(value).replace(/[&<>"']/g,c=>ENTITIES[c]!);}
/** Alias used by the data components: "safe to place inside innerHTML". */
export const safeHtml = escapeHtml;
/** UUID v4 that works on plain-HTTP LAN origins where `crypto.randomUUID` is omitted. */
export function randomId():string{
 if(typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function')return crypto.randomUUID();
 if(typeof crypto!=='undefined'&&typeof crypto.getRandomValues==='function'){
  const b=new Uint8Array(16);crypto.getRandomValues(b);
  b[6]=(b[6]!&0x0f)|0x40;b[8]=(b[8]!&0x3f)|0x80;
  const h=Array.from(b,v=>v.toString(16).padStart(2,'0')).join('');
  return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
 }
 return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2,10)}`;
}
