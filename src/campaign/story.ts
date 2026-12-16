import {CAMPAIGN_STAGES,stageIndex,type CampaignStage} from './state';
import type {OpeningStage,OpeningState} from '../opening/contracts';

// Read from the two canonical state machines. No second set of progress flags
// to reconcile on a checkpoint, a restart or a legacy save.
export const CHAPTERS=['High Table','The Lawn Guardian','Sports Hall Rescue','Barrier Down'] as const;
type Beat={
 chapter:0|1|2|3;
 log:string;
 detail:string;
 hintZh:string;
 message?:string;
};
export const BEATS:Record<CampaignStage,Beat>={
 b4_enter:{
  chapter:0,log:'B4 emergency entrance opened.',
  detail:'The last signal from the dinner came through the backup relay. Enter Building 4 to recover it.',
  hintZh:'晚宴最后一条消息卡在备用中继里。走进 4 号楼，找到键盘墙。',
 },
 b4_keyboard:{
  chapter:0,log:'Entered the emergency control room.',
  detail:'Pick up a gold letter on the plinth and fit it into the Keyboard Wall. A wrong socket turns that letter chair red; take it out again and the colour returns.',
  hintZh:'从台面拾起金色字母，按 F 放进键盘墙的空槽；放错整把字母椅会变红，按 F 取出即可复原。',
 },
 b4_flip:{
  chapter:0,log:'CPU 01 online. Service wall unlocked.',
  detail:'The service wall is lifting. The backup breaker is behind it.',
  hintZh:'等检修墙升起，后面就是备用电闸。',
 },
 b4_breaker:{
  chapter:0,log:'Service closet exposed.',
  detail:'Pull the red breaker in the open closet to power the racks.',
  hintZh:'走到打开的检修柜前按 F，合上红色电闸。',
 },
 b4_connect:{
  chapter:0,log:'Backup power restored.',
  detail:'Connect the dinner MacBook to recover the coordinator’s last message and recall the patrols.',
  hintZh:'到超算接口前按 F 接入晚宴电脑，接收协调员的留言并召回巡逻队。',
  message:'…can anyone hear me? We’re locked in the sports hall. Please, if you still have that laptop…',
 },
 to_lawn:{
  chapter:1,log:'MacBook paired. Patrols recalled.',
  detail:'B4 has paired the dinner MacBook with L001. Follow the route to the south lawn shelter.',
  hintZh:'B4 已将晚宴电脑与 L001 配对。沿地图前往南草坪掩体。',
  message:'Everyone on the dinner list is here. All 100 of us. The east door won’t open. Can you reach the lion on the lawn?',
 },
 lawn:{
  chapter:1,log:'Reached the lawn shelter.',
  detail:'Open Guardian Link with C. Route each beacon and press Q during the red warning. With both feeds down, hold F in the green ring.',
  hintZh:'按 C 打开电脑接通信标，在红色冲锋预警时按 Q 引导守卫。两路断电后，在绿色电源环内按住 F。',
 },
 to_sports:{
  chapter:2,log:'Guardian offline. East lock switched to manual control.',
  detail:'Head north through the gap between the courts. The only way in is the east door of the sports hall.',
  hintZh:'向北穿过球场之间的空隙，沿路线去体育馆东门，门锁已转为手动。',
  message:'The red light just went out. The east door is on manual now. Bring that MacBook. We’ll check the names as everyone comes out.',
 },
 sports:{
  chapter:2,log:'Reached the sports hall east door.',
  detail:'Solve the grid and open the combination lock. Stay for the headcount before sending the all-clear.',
  hintZh:'在东门按 F 解数独和密码锁。等学生撤离后，再确认人数。',
 },
 roll_call:{
  chapter:2,log:'All 100 students accounted for.',
  detail:'The headcount matches the dinner list. Press F to confirm. Your MacBook will send the all-clear to Building 4 to lift the barrier.',
  hintZh:'已与晚宴名单核对，100 人全部撤离。按 F 发送平安确认，通知 4 号楼解除屏障。',
  message:'That’s the last of us. One hundred out of one hundred. Ambassador, give B4 the all-clear.',
 },
 ending:{
  chapter:3,log:'All-clear received by Building 4.',
  detail:'The four processors are synchronizing. Look up as the sky clears.',
  hintZh:'四个处理器正在同步。抬头看，屏障就要解除了。',
 },
 done:{
  chapter:3,log:'Campus perimeter reopened.',
  detail:'Everyone is safe. The Dean’s table is waiting.',
  hintZh:'大家都安全了。晚宴还给你留着座位。',
 },
};

export function chapterLabel(index:Beat['chapter']){
 return (index===3?'Epilogue':'Chapter '+(index+1))+' · '+CHAPTERS[index];
}

export function chapterHistory(stage:CampaignStage){
 return CAMPAIGN_STAGES.slice(0,stageIndex(stage)+1).map(s=>BEATS[s].log+(BEATS[s].message?'  “'+BEATS[s].message+'”':''));
}

export function transmission(story:OpeningState,stage:CampaignStage|null){
 if(stage)return BEATS[stage].message;
 if(story.stage==='to_b4')return 'If you found the laptop, plug it into the backup racks in Building 4. I’ve got the dinner guests with me. We’re in the…';
}

/** Mid-route dialogue is keyed to landmarks, independent of walking speed. */
export function relayAt(stage:CampaignStage|OpeningStage,x:number,z:number){
 if(stage==='to_b5'&&z<0)return {index:1,line:'Just saw your shuttle pull in. Come through the doors of Building 5 and turn right. I’m by the long tables.'};
 if(stage==='to_b6'&&x<32)return {index:1,line:'The seating list is on that MacBook too. A hundred names, and I’ve just lost the connection to the printer.'};
 if(stage==='return_b5'&&x>18)return {index:1,line:'If you get this, the hall lights went out. They’re moving us up north. I’ll keep everyone together.'};
 if(stage==='to_b4'&&z>2)return {index:1,line:'…the only copy of the guest list. Keep that laptop with you. I need to know we’ve got everyone.'};
 if(stage==='to_lawn'&&z>57)return {index:1,line:'See the shelter by the lawn? Get under cover there. I’ll keep the line open.'};
 if(stage==='to_sports'){
  if(z<-76)return {index:2,line:'I can hear you on the track. Turn left between the fences. We’re at the east door.'};
  if(z<20)return {index:1,line:'The lights just went out in here. We’re lining up, hand on the shoulder in front. Keep talking.'};
 }
}
