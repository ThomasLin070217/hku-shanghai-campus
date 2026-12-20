// Local metres, north towards -Z. Plans are fitted to the existing 208 m campus.
// See references/DISTRICT.md for dates, sources and limits of the reconstruction.
export type Style='chip'|'bay'|'sand'|'steel'|'brick'|'ribbon';
export type Mass={key:string;x:number;z:number;w:number;d:number;floors:number;style:Style;step?:number};
export const pitch:Record<Style,number>={chip:4.58,bay:4.58,sand:4.12,steel:4.05,brick:3.8,ribbon:4.1};
export const heightOf=(b:Mass)=>b.floors*pitch[b.style];
export const streets={jichuang:-116,fangchun:117,jidian:126,zuchongzhi:-159,zhangdong:-380} as const;
// Sketch the bends separately from the parallel neighbourhood streets.
export const bends:[number,number][]=[[273,132],[274,51],[270,27],[230,-26],[237,-40],[330,-154],[316,-221],[404,-366],[518,-420]];
export const creek:[number,number][]=[[128,166],[168,158],[257,144],[315,127],[431,75],[485,27],[554,19],[740,-54]];
export const nearBlocks:Mass[]=[
 // Atelier Z+ plan. A1 and A4 are the two high corners.
 {key:'创芯天地 A1',x:-320,z:79,w:49,d:60,floors:21,style:'chip',step:11},
 {key:'创芯天地 A2',x:-238,z:77,w:47,d:48,floors:9,style:'chip'},
 {key:'创芯天地 A3',x:-162,z:77,w:49,d:44,floors:14,style:'chip',step:7},
 {key:'创芯天地 A4',x:-164,z:-7,w:45,d:49,floors:19,style:'chip',step:9},
 {key:'创芯天地 A5',x:-271,z:-16,w:49,d:40,floors:13,style:'chip',step:6},
 // North edge of 3C-10. The lower plinths and the tower crowns have separate footprints.
 {key:'量子湾 西',x:-70,z:181,w:47,d:42,floors:21,style:'bay'},
 {key:'量子湾 西内侧',x:-33,z:181,w:27,d:39,floors:20,style:'bay'},
 {key:'量子湾 东',x:50,z:181,w:58,d:44,floors:21,style:'bay'},
 // Zhangdong Road, southwest ochre blocks and service buildings.
 {key:'创企天地 1',x:-308,z:304,w:68,d:32,floors:8,style:'sand'},
 {key:'创企天地 2',x:-302,z:234,w:36,d:68,floors:9,style:'sand'},
 {key:'创企天地 3',x:-304,z:163,w:69,d:31,floors:9,style:'sand'},
 {key:'创企天地 4',x:-193,z:165,w:76,d:32,floors:9,style:'sand'},
 {key:'创企天地 5',x:-182,z:214,w:35,d:32,floors:4,style:'sand'},
 {key:'创企天地 6',x:-182,z:265,w:35,d:32,floors:4,style:'sand'},
 // Frontages across Zuchongzhi Road, from west to east.
 {key:'微创医疗 西楼',x:-316,z:-210,w:39,d:67,floors:6,style:'brick'},
 {key:'微创医疗 球体楼',x:-266,z:-207,w:71,d:39,floors:12,style:'steel'},
 {key:'微创医疗 主楼',x:-175,z:-228,w:63,d:37,floors:11,style:'steel'},
 {key:'AI+海洋科创中心',x:-106,z:-221,w:52,d:77,floors:7,style:'ribbon'},
 {key:'威盛物流 西',x:-36,z:-259,w:54,d:86,floors:4,style:'steel'},
 {key:'威盛物流 东',x:81,z:-227,w:40,d:83,floors:5,style:'ribbon'},
 {key:'蓝光科技园 西',x:-89,z:-354,w:75,d:30,floors:7,style:'ribbon'},
 {key:'蓝光科技园 北',x:-89,z:-409,w:75,d:30,floors:7,style:'ribbon'},
 {key:'蓝光科技园 东',x:23,z:-376,w:102,d:92,floors:4,style:'steel'}
];
for(const x of [-77,-43,-9,25,59,90]){
 nearBlocks.push({key:'量子湾 独栋 '+x,x,z:269,w:25,d:38,floors:4,style:'bay'});
}
