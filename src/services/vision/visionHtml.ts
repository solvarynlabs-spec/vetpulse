// On-device computer vision page (runs inside a hidden WebView / iframe).
// Model: COCO-SSD (MobileNet v2, TensorFlow.js) — real pretrained detector; classes include cow, sheep, horse.
// Also computes real image metrics: brightness, sharpness (variance of Laplacian) and, for videos,
// the displacement of the detected animal across sampled frames.
// Fire/smoke: colour + texture model (Chen 2004 RGB rule + Celik 2009 YCbCr rule, animals masked out, bright core,
// texture, night mode) — same model as the server (backend/app/fire.py), tested on real wildfire photos.
export function visionHtml(bridge: 'rn' | 'web') {
  const post = bridge === 'rn' ? 'window.ReactNativeWebView.postMessage(JSON.stringify(m))' : 'window.parent.postMessage(JSON.stringify(Object.assign({__vpv:1},m)),"*")';
  return `<!doctype html><html><head><meta charset="utf-8"/>
<script src="https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/@tensorflow-models/coco-ssd@2.2.3/dist/coco-ssd.min.js"></script>
</head><body>
<canvas id="c" style="display:none"></canvas>
<script>
function send(m){try{${post}}catch(e){}}
var model=null;
if(!window.cocoSsd){send({type:'status',status:'offline'});}
else{cocoSsd.load({base:'mobilenet_v2'}).then(function(m){model=m;send({type:'status',status:'ready'});}).catch(function(e){send({type:'status',status:'error',error:String(e)});});}
function metrics(el,w,h){
  var c=document.getElementById('c');var W=160,H=Math.max(1,Math.round(160*h/w));c.width=W;c.height=H;
  var x=c.getContext('2d');x.drawImage(el,0,0,W,H);var d=x.getImageData(0,0,W,H).data;
  var g=new Float32Array(W*H),sum=0;for(var i=0;i<W*H;i++){g[i]=0.299*d[i*4]+0.587*d[i*4+1]+0.114*d[i*4+2];sum+=g[i];}
  var mean=sum/(W*H),lap=[],ls=0;for(var yy=1;yy<H-1;yy++)for(var xx=1;xx<W-1;xx++){var k=yy*W+xx;var v=4*g[k]-g[k-1]-g[k+1]-g[k-W]-g[k+W];lap.push(v);ls+=v;}
  var lm=ls/lap.length,lv=0;for(var j=0;j<lap.length;j++)lv+=(lap[j]-lm)*(lap[j]-lm);
  return {brightness:Math.round(mean),sharpness:Math.round(lv/lap.length)};
}

var MASK={cow:1,sheep:1,horse:1,dog:1,person:1,cat:1,bird:1,bear:1,elephant:1,zebra:1,giraffe:1};
function fireAnalyse(el,w,h,dets){
  var c=document.getElementById('c');var W=220,H=Math.max(1,Math.round(220*h/w));if(h>w){H=220;W=Math.max(1,Math.round(220*w/h));}
  c.width=W;c.height=H;var x=c.getContext('2d');x.drawImage(el,0,0,W,H);var d=x.getImageData(0,0,W,H).data,N=W*H;
  var Y=new Float32Array(N),Cb=new Float32Array(N),Cr=new Float32Array(N),my=0,mcb=0,mcr=0;
  for(var i=0;i<N;i++){var R=d[i*4],G=d[i*4+1],B=d[i*4+2];Y[i]=0.257*R+0.504*G+0.098*B+16;Cb[i]=-0.148*R-0.291*G+0.439*B+128;Cr[i]=0.439*R-0.368*G-0.071*B+128;my+=Y[i];mcb+=Cb[i];mcr+=Cr[i];}
  my/=N;mcb/=N;mcr/=N;
  var mask=new Uint8Array(N);
  (dets||[]).forEach(function(o){if(!MASK[o.label]||o.score<0.3)return;var mx=o.box[2]*0.1,mY=o.box[3]*0.1;
    var x0=Math.max(0,Math.floor((o.box[0]-mx)*W)),x1=Math.min(W-1,Math.ceil((o.box[0]+o.box[2]+mx)*W)),y0=Math.max(0,Math.floor((o.box[1]-mY)*H)),y1=Math.min(H-1,Math.ceil((o.box[1]+o.box[3]+mY)*H));
    for(var yy=y0;yy<=y1;yy++)for(var xx=x0;xx<=x1;xx++)mask[yy*W+xx]=1;});
  var nf=0,core=0,smoke=0,grad=0,minx=W,miny=H,maxx=0,maxy=0,ys=[];for(var k=0;k<N;k++)ys.push(Y[k]);ys.sort(function(a,b){return a-b});
  var night=my<60&&ys[Math.floor(N*0.9)]<150;
  for(var yy2=1;yy2<H-1;yy2++)for(var xx2=1;xx2<W-1;xx2++){var j=yy2*W+xx2;var R=d[j*4],G=d[j*4+1],B=d[j*4+2];
    var mxv=Math.max(R,G,B),mnv=Math.min(R,G,B),S=mxv>0?(mxv-mnv)/mxv*100:0,I=(R+G+B)/3;
    if(S<18&&Math.abs(R-G)<18&&Math.abs(G-B)<22&&I>110&&I<235)smoke++;
    if(mask[j])continue;
    var rgb=R>150&&R>=G&&G>B&&S>=(255-R)*55/150;
    var ycc=Y[j]>Cb[j]&&Cr[j]>Cb[j]&&Math.abs(Cr[j]-Cb[j])>=40&&Y[j]>my&&Cb[j]<mcb&&Cr[j]>mcr;
    if(rgb&&ycc){nf++;if(R>240&&G>150)core++;var gx=(Y[j+1]-Y[j-1])/2,gy=(Y[j+W]-Y[j-W])/2;grad+=Math.sqrt(gx*gx+gy*gy);
      if(xx2<minx)minx=xx2;if(xx2>maxx)maxx=xx2;if(yy2<miny)miny=yy2;if(yy2>maxy)maxy=yy2;}}
  var ratio=nf/N,coreShare=nf?core/nf:0,texture=nf?grad/nf:0,smokeR=smoke/N;
  var kr=night?0.003:0.02,cn=night?0.03:0.15;
  var score=(1-Math.exp(-ratio/kr))*Math.min(1,coreShare/cn)*Math.min(1,texture/9);
  if(nf)score=Math.min(1,score+0.12*Math.min(1,smokeR/0.2));
  return {ratio:Math.round(ratio*1e4)/1e4,core:Math.round(coreShare*1e3)/1e3,texture:Math.round(texture*100)/100,smoke:Math.round(smokeR*1e4)/1e4,score:Math.round(score*1e3)/1e3,night:night,
    box:nf?[minx/W,miny/H,(maxx-minx)/W,(maxy-miny)/H]:null};
}
function detectEl(el,w,h){return model.detect(el,20,0.35).then(function(p){return p.map(function(o){return {label:o.class,score:o.score,box:[o.bbox[0]/w,o.bbox[1]/h,o.bbox[2]/w,o.bbox[3]/h]};});});}
function handle(msg){
  if(!msg||msg.type!=='detect')return;
  if(!model){send({type:'result',id:msg.id,error:'model-not-ready'});return;}
  if(msg.kind==='video'){
    var v=document.createElement('video');v.muted=true;v.playsInline=true;v.src=msg.src;
    v.onloadeddata=function(){
      var dur=v.duration||1,frames=[],n=6,i=0;var w=v.videoWidth,h=v.videoHeight;
      function step(){ if(i>=n){send({type:'result',id:msg.id,width:w,height:h,frames:frames,metrics:metrics(v,w,h)});return;}
        v.currentTime=Math.min(dur-0.05,(i+0.5)*dur/n);}
      v.onseeked=function(){detectEl(v,w,h).then(function(p){frames.push({t:v.currentTime,detections:p,fire:fireAnalyse(v,w,h,p)});i++;step();});};
      step();
    };
    v.onerror=function(){send({type:'result',id:msg.id,error:'video-decode'});};
    return;
  }
  var img=new Image();
  img.onload=function(){var w=img.naturalWidth,h=img.naturalHeight;detectEl(img,w,h).then(function(p){send({type:'result',id:msg.id,width:w,height:h,detections:p,fire:fireAnalyse(img,w,h,p),metrics:metrics(img,w,h)});});};
  img.onerror=function(){send({type:'result',id:msg.id,error:'image-decode'});};
  img.src=msg.src;
}
window.addEventListener('message',function(e){try{handle(typeof e.data==='string'?JSON.parse(e.data):e.data);}catch(err){}});
document.addEventListener('message',function(e){try{handle(JSON.parse(e.data));}catch(err){}});
</script></body></html>`;
}
