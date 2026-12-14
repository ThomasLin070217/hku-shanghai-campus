/**
 * Prologue narration: the recorded clips, the timeline built from their real
 * durations (assets/audio/prologue/clips.json) and the bundled mp3 URLs the
 * cinematic plays. Every URL is static because Vite cannot analyse a template
 * path.
 */
import manifest from '../../assets/audio/prologue/clips.json';
import {prologueTimeline,type PrologueClip} from './prologueTimeline';

export const PROLOGUE_CLIPS: PrologueClip[] = manifest.clips.map((clip): PrologueClip => ({
  id: clip.id,
  speaker: clip.speaker as PrologueClip['speaker'],
  text: clip.text,
  duration: clip.duration,
  file: clip.file,
  voiceId: clip.voiceId,
}));

// Use the existing world-setting and Magic Hour takes. The two explanatory
// interior takes stay in the recording archive, not in this outdoor edit.
import staff from '../../assets/audio/npc/staff/clips.json';
import {STAFF_VOICE_URLS} from './voice';
const greeting=staff.clips.find(c=>c.id==='staff-line1')!;
export const PROLOGUE_EDIT:PrologueClip[]=[PROLOGUE_CLIPS[0],PROLOGUE_CLIPS[3],
 {...greeting,speaker:'staff',voiceId:'dinner-coordinator'}];
const timeline = prologueTimeline(PROLOGUE_EDIT);

export const PROLOGUE_LINES = timeline.lines;
export const PROLOGUE_TOTAL = timeline.total;

// Recorded sentence breaks (seconds from the start of each take). Keep all
// text in the recording manifest rather than duplicating it in another script.
const sentenceTimes:Record<string,number[]>={'prologue-1':[0,6.55],'prologue-4':[0,2.9,10.4,16.65]};
export const PROLOGUE_CAPTIONS=PROLOGUE_LINES.flatMap(line=>{
 const times=sentenceTimes[line.id]??[0];
 const sentences=line.text.split(/(?<=\.)\s+/);
 if(times.length!==sentences.length)return [{start:line.start,end:line.end,text:line.text}];
 return sentences.map((text,i)=>({start:line.start+times[i],end:line.start+(times[i+1]??line.duration),text}));
});

export const PROLOGUE_URLS: Record<string, URL> = {
  'prologue-1': new URL('../../assets/audio/prologue/prologue-1.mp3', import.meta.url),
  'staff-line1': STAFF_VOICE_URLS['staff-line1'],
  'prologue-4': new URL('../../assets/audio/prologue/prologue-4.mp3', import.meta.url),
};
