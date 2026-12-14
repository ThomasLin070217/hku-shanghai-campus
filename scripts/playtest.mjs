// Read-only handoff. Project just the player-facing fields, never storage or
// raw debug objects. A client still needs the page grant and a fresh epoch.
export function briefing(port,protocolVersion,result,events){
 const s=result.state,mission=s?.opening?.playtest;
 const status=!s?'waiting_for_game':!mission?'wrong_experience':mission.stage==='done'?'finished'
  :s.paused||!s.aiEnabled?'needs_user':s.owner?'controlled':'available';
 return {
  ok:true,protocolVersion,schema:'campus-playtest/1',base:'http://127.0.0.1:'+port,status,
  ...(result.error?{connectionError:result.error}:{}),
  quickStart:{inspect:'npm run agent:playtest -- --inspect',run:'npm run agent:playtest -- --wait',
   isolatedCheck:'npm run check:playtest',mcp:'campus_playtest',
   notes:'Run from the local project root. The live runner starts only when available, waits up to 120 s for the initial grant with --wait, and prints JSON lines. Exit 0 finished, 1 finding or failure, 2 waiting for setup or consent.'},
  instructions:[
   'Play the campaign and report reproducible bugs. Use a local HTTP client. Start npm run play if needed. Progress autosaves to the current browser profile.',
   'Open http://127.0.0.1:5184/?experience=opening in a dedicated profile. Only the human may choose Restart / AI control > Enable AI control. Keep the game focused.',
   'When available POST /acquireControl {"agentId":"qa-unique-id"}. Never take an existing session. Use the returned controlEpoch. All POST bodies are application/json.',
   'Refresh GET /playtest. Send one POST /act at a time, with a new commandId, controlEpoch, durationMs and either directive or interact. GET /commands/{commandId} until terminal. Inspect operation.ok, not just acceptance.',
   'Watch for pauses, control loss, stale epochs or a stationary player. Stop on takeover. POST /releaseControl {"controlEpoch":...} in finally if still owner. GET /capabilities for all schemas.'
  ],
  examples:[{commandId:'unique-1',controlEpoch:'<grant>',durationMs:15000,directive:{type:'walkTo',position:[63.4,0,27.8],sprint:true}},
   {commandId:'unique-2',controlEpoch:'<grant>',durationMs:900,interact:'<mission.interactions item>'}],
  rules:{
   movement:'Metres. Position [x,y,z], route [x,z]. Follow corners in order from nearest segment. For B4 use mechanic.stand. For laptop and sports door use lookAt on target or mechanic.door when near.',
   keyboard:'Return all loose gold stools in any order, then key_Enter.',
   lawn:'MacBook 3x3 bitmasks N1 E2 S4 W8, row-major. turn_0..8 clockwise. Connect west of tile 3 to east of 5, send_link. Leave shelter for ring, redirect during chargeWarn. Repeat. In green ring renew hold_ring every 500ms with durationMs 1000 until shutdown.',
   sports:'Append solved digits to mechanic.puzzle.prefix. Sudoku blanks in row order, then answer the hint. Wait for outside count before clearance.',
  },
  evidence:{events:'GET /events?afterSeq=N',screenshot:'POST /screenshot {}',detail:'GET /observe',report:['stage','frame','revision','steps','expected','actual','lastCommand','collisions','events','render']},
  ...(s?{frame:s.frame,timeMs:s.timeMs,revision:s.world?.revision,owner:s.owner,pausedReason:s.pausedReason,
   player:s.player,mission,render:s.render,lastCommand:s.lastCommand,collisions:s.collisions,eventSeq:s.eventSeq,events}:{}),
 };
}
