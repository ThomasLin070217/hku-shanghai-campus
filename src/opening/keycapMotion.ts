import type {Group,Vector3} from 'three';

// Shared by the original detachable keyboard preview and the B4 campaign.
// Time is measured from pickup, then from first contact with the socket.
export const FLIGHT_MS=700,SEAT_MS=450;
export function returnKeycap(group:Group,from:Vector3,rest:Vector3,yaw:number,elapsed:number){
 const t=Math.min(1,elapsed/FLIGHT_MS);
 const eased=t<.5?2*t*t:1-2*(1-t)**2;
 const lift=Math.sin(Math.PI*t);
 group.position.lerpVectors(from,rest,eased);
 group.position.y+=lift*.34;
 group.rotation.set(-Math.PI/2*(1-eased)+lift*.22,yaw*(1-eased),lift*.20);
 group.scale.setScalar(1+lift*.08);
 return t===1;
}
export function seatKeycap(group:Group,rest:Vector3,elapsed:number){
 const t=Math.min(1,elapsed/SEAT_MS);
 // No z push-in: the socket's USB connector sits only ~1 mm behind the cap face,
 // so sinking the cap during this beat puts the connector in front of its letter.
 group.position.copy(rest);
 group.rotation.set(0,0,0);
 group.scale.setScalar(1-.035*Math.sin(t*Math.PI));
 return t;
}
