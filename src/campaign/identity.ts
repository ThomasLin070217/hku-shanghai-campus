import crest from '../model/hall-crest.json';
import './identity.css';

// Reuse the pixel crest sampled for the auditorium facade.
export function campusSignature(){
  const row=document.createElement('div');
  row.className='campus-signature';
  const badge=document.createElement('canvas');
  badge.width=crest.rows[0].length;badge.height=crest.rows.length;
  badge.setAttribute('aria-hidden','true');
  const ink=badge.getContext('2d');
  if(ink)crest.rows.forEach((line,y)=>{
    for(let x=0;x<line.length;x++)if(line[x]!=='.'){
      ink.fillStyle='#'+crest.palette[Number(line[x])];ink.fillRect(x,y,1,1);
    }
  });
  row.innerHTML='<b>HKU</b><strong>CDS</strong><span>School of Computing<br>and Data Science</span>';
  row.prepend(badge);
  return row;
}

export function setWordmark(title:HTMLElement){
  // An intrinsically sized wordmark never creates a scrollable text
  // box. Keep the name as accessible text across platform font changes.
  title.setAttribute('aria-label','BARRIER 2030');
  title.innerHTML='<svg aria-hidden="true" viewBox="0 0 500 85" xmlns="http://www.w3.org/2000/svg">'
    +'<text y="72" x="1" textLength="313" lengthAdjust="spacingAndGlyphs">BARRIER</text> '
    +'<text y="72" x="328" textLength="170" lengthAdjust="spacingAndGlyphs">2030</text></svg>';
}
