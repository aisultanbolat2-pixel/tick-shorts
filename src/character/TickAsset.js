import {Group, Quaternion, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

const emotions=['neutral','happy','scared','angry','surprised'];
const motions=['idle','walk','run','talk','shocked','sneak','jump'];
const {sin,cos,min,max,PI,exp}=Math;

// Cache the returned template once per page. Instances share immutable geometries
// and materials but never pose state. The file is a rigid joint hierarchy.
export async function loadTickTemplate(url){
  const scene=(await new GLTFLoader().loadAsync(url)).scene;
  return scene.getObjectByName('Tick');
}

export function tickFromTemplate(template){
  if(!template)throw Error('Missing Tick GLB template');
  const group=new Group(), model=template.clone(true);group.add(model);
  group.name='TickController';
  model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
  const get=n=>{const a=model.getObjectByName(n);if(!a)throw Error('Missing Tick node '+n);return a;};
  const rig=get('Rig'), body=get('Spine'), head=get('Head');
  const smile=get('Smile'), gasp=get('Gasp'), footCenter=new Vector3(0,-75.5,38);
  const limbs=[-1,1].map(s=>{
    const f=n=>get(n+(s<0?'L':'R'));
    const leg=f('Leg'),knee=f('Knee'),shoe=f('Shoe');
    const rest=leg.quaternion.clone().multiply(knee.quaternion).multiply(shoe.quaternion);
    return {s,leg,knee,shoe,rest,eye:f('Eye'),pupil:f('Pupil'),brow:f('Brow'),ear:f('Ear'),arm:f('Arm'),elbow:f('Elbow')};
  });
  const point=new Vector3(),q=new Quaternion();
  let elapsed=0,local=0,emotion='neutral',last={action:'idle'};

  function draw(t,options,phaseTime){
    const action=options.action??'idle';
    if(!motions.includes(action))throw Error('Unknown Tick action '+action);
    const moving=['walk','sneak','run'].includes(action);
    const running=action==='run',crouch=action==='sneak',talk=action==='talk';
    const shock=action==='shocked'||emotion==='surprised',fear=emotion==='scared',anger=emotion==='angry',joy=emotion==='happy';
    const phase=t*(running?13:crouch?5.4:8.4);
    const stride=moving?(running?.76:crouch?.24:.42):0;
    const jump=action==='jump'?max(0,min(1,(phaseTime-.09)/.74)):0;
    const airborne=4*jump*(1-jump);
    const gaze=max(-1,min(1,options.lookX??0));
    const blink=max(.025,1-exp(-Math.pow(((t+.23)%3.24-1.6)/.061,2)));
    const react=shock?exp(-6*phaseTime)*sin(phaseTime*14):0;
    body.rotation.set((crouch?.22:running?.14:0)+.017*sin(t*3)-.12*react,.105*stride*sin(phase),.045*stride*cos(phase));
    body.position.y=520+2.7*sin(t*3.4)+9*react;
    head.position.z=12;head.rotation.order='YXZ';
    head.rotation.set(-body.rotation.x*.59+.022*sin(3.2*t)-(shock?.09:0)+.04*Number(talk)*sin(9*t),
                      .34*gaze-.62*body.rotation.y,.04*sin(t*2.7)+(joy?-.085:fear?.1:0)+react*.15);
    const open=(talk?.18+.8*Math.abs(sin(12*t)):0);
    gasp.visible=shock||fear||open>.37;
    gasp.scale.set(shock?1:fear?.82:1.55,shock?1:fear?.61:open,1);
    smile.visible=!gasp.visible;
    smile.scale.set(joy?1.18:1,anger?-.81:joy?1.33:1,1);
    let lowest=Infinity;
    for(const {s,leg,knee,shoe,rest,eye,pupil,brow,ear,arm,elbow} of limbs){
      eye.scale.y=blink*(anger?.71:shock||fear?1.12:.94);
      pupil.position.x=-6*s+9*gaze;
      brow.position.y=30+(fear||shock?9:anger?-4:joy?4:s*4)+3*react;
      brow.rotation.z=(anger?.33:fear?-.42:shock?-.17:0)*s+(joy?.08:.04);
      ear.rotation.x=(.035+stride*.18)*sin(phase*.75+s*.37)+.15*react+.19*airborne;
      ear.rotation.z=.034*cos(t*3.45+s*.56)+.1*stride*cos(phase)+s*(.17*react-.12*airborne);
      arm.rotation.set(-s*stride*sin(phase)-.06-.18*Number(shock),0,
        s*(.138+.015*sin(3*t)+.21*Number(shock)+airborne*.94+.12*Number(fear)));
      elbow.rotation.x=-(running?.74:talk?.32+.14*s*sin(t*4.4):.08);
      leg.rotation.order='ZXY';
      leg.rotation.x=stride*s*sin(phase)-(crouch?.51:0)-airborne*.44;
      knee.rotation.x=stride*max(0,s*cos(phase))*(running?1.32:.74)+(crouch?.86:0)+airborne*.68;
      q.copy(leg.quaternion).multiply(knee.quaternion).invert().multiply(rest);
      shoe.quaternion.copy(q);
      point.copy(footCenter);
      for(const j of [shoe,knee,leg])point.applyQuaternion(j.quaternion).add(j.position);
      lowest=min(lowest,point.y);
    }
    rig.position.y=-lowest+205*airborne;
  }
  function sample(t,options={}){
    if(!Number.isFinite(t)||t<0)throw Error('Invalid sample time');
    if(options.emotion!==undefined){
      if(!emotions.includes(options.emotion))throw Error('Bad Tick emotion');
      emotion=options.emotion;
    }
    elapsed=t;local=options.actionTime??t;last={...options};draw(elapsed,last,local);
  }
  function update(dt,options={}){
    if(!Number.isFinite(dt)||dt<0)throw Error('Invalid dt');
    if((options.action??'idle')!==(last.action??'idle'))local=0;
    sample(elapsed+dt,{...options,actionTime:local+dt});
  }
  function setEmotion(e){
    if(!emotions.includes(e))throw Error('Unknown Tick emotion '+e);
    emotion=e;draw(elapsed,last,local);
  }
  sample(0);
  return {group,update,setEmotion,getEmotion:()=>emotion,sample};
}
