// Leaflet + OpenStreetMap page rendered inside a WebView (native) or an iframe (web).
export interface MapMarker { id: string; lat: number; lng: number; label: string; color: string; photo?: string; kind?: 'animal' | 'farm' | 'me' | 'fire' | 'safe' | 'vet' | 'police' }
export interface MapTrack { id: string; color: string; pts: { lat: number; lng: number }[]; dash?: boolean }
export interface MapCircle { id: string; lat: number; lng: number; radius: number; color: string; label: string; fill?: number }
export interface MapPolygon { id: string; pts: { lat: number; lng: number }[]; color: string; label: string; draft?: boolean }
export interface MapData { markers: MapMarker[]; tracks: MapTrack[]; circles: MapCircle[]; polygons?: MapPolygon[]; satellite: boolean; fit?: boolean; center?: [number, number]; zoom?: number; focus?: string }

export function mapHtml(initial: MapData, bridge: 'rn' | 'web') {
  const post = bridge === 'rn' ? 'window.ReactNativeWebView.postMessage(JSON.stringify(m))' : 'window.parent.postMessage(JSON.stringify(Object.assign({__vp:1},m)),"*")';
  return `<!doctype html><html><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>
html,body,#map{margin:0;height:100%;width:100%;background:#dfe7e2;font-family:Inter,-apple-system,Roboto,sans-serif}
.vp{display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);}
.vp .ph{width:42px;height:42px;border-radius:50%;border:3px solid var(--c);background:var(--c) center/cover no-repeat;box-shadow:0 4px 12px rgba(0,0,0,.35)}
.vp .tip{width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:8px solid var(--c);margin-top:-1px}
.vp .nm{margin-top:2px;background:rgba(15,23,42,.85);color:#fff;font-size:11px;font-weight:600;padding:2px 7px;border-radius:8px;white-space:nowrap}
.farm{background:#0F172A;color:#fff;border-radius:10px;padding:4px 8px;font-size:11px;font-weight:700;white-space:nowrap;transform:translate(-50%,-50%);border:2px solid #10B981}
.vtx{width:14px;height:14px;border-radius:7px;background:#FBBF24;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5);transform:translate(-50%,-50%)}.vtx.first{background:#10B981;width:18px;height:18px;border-radius:9px}
.drawing .leaflet-container{cursor:crosshair}
.fire{font-size:30px;transform:translate(-50%,-50%);filter:drop-shadow(0 0 10px #ff5a00);animation:fp 1s ease-in-out infinite alternate}
@keyframes fp{from{transform:translate(-50%,-50%) scale(.9)}to{transform:translate(-50%,-50%) scale(1.15)}}
.safe{background:#059669;color:#fff;border-radius:12px;padding:5px 9px;font-size:12px;font-weight:700;white-space:nowrap;transform:translate(-50%,-50%);border:2px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,.35)}
.vet{background:#fff;color:#0F172A;border-radius:12px;padding:4px 8px;font-size:11px;font-weight:700;white-space:nowrap;transform:translate(-50%,-100%);border:2px solid #10B981;box-shadow:0 3px 10px rgba(0,0,0,.25)}
.pol{background:var(--c);color:#fff;border-radius:12px;padding:4px 8px;font-size:11px;font-weight:700;white-space:nowrap;transform:translate(-50%,-100%);border:2px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,.3)}
.err{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;color:#334155;font-size:14px}
</style></head><body><div id="map"></div>
<script>
function send(m){try{${post}}catch(e){}}
if(!window.L){document.body.innerHTML='<div class="err">Carte indisponible hors connexion.<br/>Map unavailable offline.</div>';send({type:'offline'});}
else{
var map=L.map('map',{zoomControl:false,attributionControl:true}).setView([${initial.center?.[0] ?? 36.19},${initial.center?.[1] ?? 5.32}],${initial.zoom ?? 15});
var osm=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'});
var sat=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Imagery © Esri'});
var layers=L.layerGroup().addTo(map);var cur=null;var first=true;var mk={};
map.on('click',function(e){send({type:'mapPress',lat:e.latlng.lat,lng:e.latlng.lng});});
function update(d){
  var want=d.satellite?sat:osm; if(cur!==want){if(cur)map.removeLayer(cur);want.addTo(map);cur=want;}
  layers.clearLayers();mk={};var b=[];
  (d.circles||[]).forEach(function(c){var ci=L.circle([c.lat,c.lng],{radius:c.radius,color:c.color,weight:2,dashArray:c.fill!=null?null:'6 6',fillOpacity:c.fill!=null?c.fill:.08}).bindTooltip(c.label).addTo(layers);var cb=ci.getBounds();b.push([cb.getSouth(),cb.getWest()]);b.push([cb.getNorth(),cb.getEast()]);});
  (d.polygons||[]).forEach(function(pg){
    var ll=pg.pts.map(function(p){return[p.lat,p.lng]});
    if(pg.draft){
      document.body.className='drawing';
      if(ll.length>1)L.polyline(ll,{color:pg.color,weight:3,dashArray:'8 6'}).addTo(layers);
      if(ll.length>2)L.polygon(ll,{color:pg.color,weight:0,fillOpacity:.18}).addTo(layers);
      ll.forEach(function(p,i){L.marker(p,{interactive:false,icon:L.divIcon({className:'',html:'<div class="vtx'+(i===0?' first':'')+'"></div>',iconSize:[0,0]})}).addTo(layers);});
    } else {
      L.polygon(ll,{color:pg.color,weight:3,fillOpacity:.12,dashArray:'2 7',lineCap:'round'}).bindTooltip(pg.label,{sticky:true}).addTo(layers);
      ll.forEach(function(p){b.push(p);});
    }
  });
  if(!(d.polygons||[]).some(function(pg){return pg.draft})) document.body.className='';
  (d.tracks||[]).forEach(function(t){if(t.pts.length>1){L.polyline(t.pts.map(function(p){return[p.lat,p.lng]}),{color:t.color,weight:t.dash?4:3,opacity:t.dash?.95:.75,dashArray:t.dash?'10 8':null}).addTo(layers);}});
  (d.markers||[]).forEach(function(m){
    var html;
    if(m.kind==='farm'){html='<div class="farm">🏠 '+m.label+'</div>';}
    else if(m.kind==='fire'){html='<div class="fire">🔥</div>';}
    else if(m.kind==='safe'){html='<div class="safe">🚩 '+m.label+'</div>';}
    else if(m.kind==='vet'){html='<div class="vet">🩺 '+m.label+'</div>';}
    else if(m.kind==='police'){html='<div class="pol" style="--c:'+m.color+'">🛡 '+m.label+'</div>';}
    else{html='<div class="vp" style="--c:'+m.color+'"><div class="ph" style="background-image:url(\\''+(m.photo||'')+'\\')"></div><div class="tip"></div><div class="nm">'+m.label+'</div></div>';}
    var x=L.marker([m.lat,m.lng],{icon:L.divIcon({className:'',html:html,iconSize:[0,0]})}).addTo(layers);
    x.on('click',function(){send({type:'marker',id:m.id});});mk[m.id]=x;b.push([m.lat,m.lng]);
  });
  if(d.focus&&mk[d.focus]){map.setView(mk[d.focus].getLatLng(),17,{animate:true});}
  else if((d.fit||first)&&b.length){map.fitBounds(b,{padding:[24,24],maxZoom:16});}
  first=false;
}
window.vpUpdate=update;
window.addEventListener('message',function(e){try{var d=typeof e.data==='string'?JSON.parse(e.data):e.data;if(d&&d.__vpUpdate)update(d.data);}catch(err){}});
document.addEventListener('message',function(e){try{var d=JSON.parse(e.data);if(d&&d.__vpUpdate)update(d.data);}catch(err){}});
update(${JSON.stringify(initial)});
send({type:'ready'});
}
</script></body></html>`;
}
