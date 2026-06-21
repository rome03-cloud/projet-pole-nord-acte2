
var QRGen=(function(){
"use strict";
var EXP=new Uint8Array(512),LOG=new Uint8Array(256);
(function(){var x=1;for(var i=0;i<255;i++){EXP[i]=x;LOG[x]=i;x=x<<1;if(x&256)x^=285;}for(var i=255;i<512;i++)EXP[i]=EXP[i-255];})();
function gmul(a,b){if(a===0||b===0)return 0;return EXP[(LOG[a]+LOG[b])%255];}
function gpoly(ec){var p=[1];for(var i=0;i<ec;i++){var q=[1,EXP[i]];var r=new Array(p.length+1).fill(0);for(var a=0;a<p.length;a++)for(var b=0;b<q.length;b++)r[a+b]^=gmul(p[a],q[b]);p=r;}return p;}
function rsEncode(data,ec){var g=gpoly(ec),res=new Array(g.length-1).fill(0);for(var i=0;i<data.length;i++){var coef=data[i]^res.shift();res.push(0);for(var j=0;j<g.length-1;j++)res[j]^=gmul(g[j],coef);}return res;}
var DC=[16,28,44,64,86,108,124,154,182,216];
var EC_PER=[10,16,26,18,24,16,18,22,22,26];
function version(len){for(var v=1;v<=10;v++)if(DC[v-1]>=len+2)return v;return 10;}
function encode(text){
  var bytes=[];for(var i=0;i<text.length;i++){var c=text.charCodeAt(i);if(c>0x7f){var b=encodeURIComponent(text[i]).replace(/%/g,'');for(var j=0;j<b.length;j+=2)bytes.push(parseInt(b.slice(j,j+2),16));}else bytes.push(c);}
  var ver=version(bytes.length),dc=DC[ver-1],bits=[];
  function addBits(val,len){for(var i=len-1;i>=0;i--)bits.push((val>>i)&1);}
  addBits(4,4);addBits(bytes.length,8);for(var i=0;i<bytes.length;i++)addBits(bytes[i],8);
  for(var i=0;i<4&&bits.length<dc*8;i++)bits.push(0);while(bits.length%8)bits.push(0);
  var pad=[0xEC,0x11],pi=0;while(bits.length<dc*8){for(var i=0;i<8;i++)bits.push((pad[pi]>>(7-i))&1);pi^=1;}
  var data=[];for(var i=0;i<dc;i++){var b=0;for(var j=0;j<8;j++)b=(b<<1)|bits[i*8+j];data.push(b);}
  var ecc=rsEncode(data,EC_PER[ver-1]),allBytes=data.concat(ecc),msgBits=[];
  for(var i=0;i<allBytes.length;i++)for(var j=7;j>=0;j--)msgBits.push((allBytes[i]>>j)&1);
  var size=ver*4+17,mod=Array.from({length:size},function(){return new Uint8Array(size);}),reserved=Array.from({length:size},function(){return new Uint8Array(size);});
  function setFunc(r,c,v){if(r>=0&&r<size&&c>=0&&c<size){mod[r][c]=v;reserved[r][c]=1;}}
  function finder(tr,tc){for(var r=0;r<7;r++)for(var c=0;c<7;c++){var v=(r===0||r===6||c===0||c===6)?1:(r>=2&&r<=4&&c>=2&&c<=4)?1:0;setFunc(tr+r,tc+c,v);}for(var i=-1;i<=7;i++){setFunc(tr+i,tc-1,0);setFunc(tr+i,tc+7,0);setFunc(tr-1,tc+i,0);setFunc(tr+7,tc+i,0);}}
  finder(0,0);finder(0,size-7);finder(size-7,0);
  for(var i=8;i<size-8;i++){setFunc(6,i,(i%2===0)?1:0);setFunc(i,6,(i%2===0)?1:0);}
  setFunc(size-8,8,1);
  if(ver>=2){var apc=[6,size-7];if(ver>=3)apc=[6,Math.round(size/2),size-7];for(var ai=0;ai<apc.length;ai++)for(var aj=0;aj<apc.length;aj++){var ar=apc[ai],ac=apc[aj];if(reserved[ar][ac])continue;for(var r=-2;r<=2;r++)for(var c=-2;c<=2;c++){setFunc(ar+r,ac+c,(r===-2||r===2||c===-2||c===2||( r===0&&c===0))?1:0);}}}
  var fmtPositions=[[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8],[8,size-1],[8,size-2],[8,size-3],[8,size-4],[8,size-5],[8,size-6],[8,size-7],[size-7,8],[size-6,8],[size-5,8],[size-4,8],[size-3,8],[size-2,8],[size-1,8]];
  fmtPositions.forEach(function(p){if(p[0]>=0&&p[0]<size&&p[1]>=0&&p[1]<size)reserved[p[0]][p[1]]=1;});
  var bit=0,dir=-1,row=size-1,col=size-1;
  while(col>=0&&bit<msgBits.length){if(col===6)col--;var cols=[col,col-1];for(var ci=0;ci<2;ci++){var c=cols[ci];if(c<0||c>=size)continue;if(!reserved[row][c]){mod[row][c]=msgBits[bit++]||0;}}if((row===0&&dir===-1)||(row===size-1&&dir===1)){dir=-dir;col-=2;}else row+=dir;}
  for(var r=0;r<size;r++)for(var c=0;c<size;c++)if(!reserved[r][c]&&(r+c)%2===0)mod[r][c]^=1;
  var fmtStr=[1,0,1,0,1,0,0,0,0,0,1,0,0,1,0],fp=[[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
  for(var i=0;i<15;i++){if(fp[i][0]<size&&fp[i][1]<size)mod[fp[i][0]][fp[i][1]]=fmtStr[i];}
  for(var i=0;i<8;i++){if(size-1-i>=0)mod[size-1-i][8]=fmtStr[i];if(size-8+i<size)mod[8][size-8+i]=fmtStr[14-i];}
  return{mod:mod,size:size};
}
function draw(container,text,px){
  var q=encode(text),size=q.size,mod=q.mod,quiet=3,total=size+quiet*2;
  var svg=['<svg xmlns="http://www.w3.org/2000/svg" width="'+px+'" height="'+px+'" viewBox="0 0 '+total+' '+total+'"><rect width="'+total+'" height="'+total+'" fill="white"/>'];
  for(var r=0;r<size;r++)for(var c=0;c<size;c++)if(mod[r][c])svg.push('<rect x="'+(c+quiet)+'" y="'+(r+quiet)+'" width="1" height="1" fill="black"/>');
  svg.push('</svg>');
  container.innerHTML=svg.join('');
}
return{draw:draw};
})();

