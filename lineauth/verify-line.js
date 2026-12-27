'use strict';
async function verifyLine(token,channel,transport,now=Date.now){
  if(typeof token!=='string'||!/^[\x21-\x7e]{10,2048}$/.test(token) ||
     typeof channel!=='string'||!/^\d{6,12}$/.test(channel))throw Error('invalid login');
  const started=now(),signal=AbortSignal.timeout(8000);
  async function read(url,headers){
    const response=await transport(url,{headers,method:'GET',cache:'no-store',redirect:'error',signal});
    if(response.status!==200||response.redirected||signal.aborted ||
       (response.url && response.url!==url) || !/^application\/json\b/i.test(response.headers.get('content-type')))throw Error();
    const text=await response.text();
    if(signal.aborted||text.length>16384)throw Error();
    return JSON.parse(text);
  }
  try{
    const url='https://api.line.me/oauth2/v2.1/verify?'+new URLSearchParams({access_token:token});
    const info=await read(url,{});
    if(info.client_id!==channel || !Number.isSafeInteger(info.expires_in) || info.expires_in<=0 ||
       info.expires_in>2592000 || !String(info.scope||'').split(' ').includes('profile'))throw Error();
    const expiry=started+info.expires_in*1000;
    const profile=await read('https://api.line.me/v2/profile',{Authorization:'Bearer '+token});
    if(now()>=expiry || !/^U[0-9a-f]{32}$/.test(profile.userId) || typeof profile.userId!=='string')throw Error();
    return {uid:profile.userId,channel,expiry};
  }catch{throw Error('invalid login');}
}
module.exports={verifyLine};
