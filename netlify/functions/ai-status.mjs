// Authenticated, read-only AI connection check. Never exposes keys or article text.
// Confirms whether the deployed Netlify Function's key is accepted by OpenAI.
// Uses /v1/models rather than a paid draft. Successful authentication does not
// guarantee sufficient quota, project model permissions or future API availability.
import {timingSafeEqual} from "node:crypto";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
export default async function handler(request){
 if(request.method!=="GET")return json({error:"GET required"},405);
 const configured=process.env.MANAGER_ACCESS_KEY;
 if(!configured)return json({ready:false,error:"Set MANAGER_ACCESS_KEY in Netlify environment variables to enable AI drafting."},503);
 const provided=request.headers.get("x-manager-key")||"";
 const a=Buffer.from(configured),b=Buffer.from(provided);
 if(!provided||a.length!==b.length||!timingSafeEqual(a,b))return json({ready:false,error:"Incorrect manager key. Check MANAGER_ACCESS_KEY in Netlify."},401);
 const key=process.env.OPENAI_API_KEY||"";
 if(!key)return json({ready:false,diagnostic:"missing_key",error:"OPENAI_API_KEY is missing from the deployed Netlify Function. Set it for Production / Functions and redeploy."});
 if(key!==key.trim()||!key.startsWith("sk-"))return json({ready:false,diagnostic:"invalid_format",error:"The deployed OPENAI_API_KEY contains spaces or does not look like an OpenAI secret key. Check the Netlify value and redeploy."});
 try{
  const response=await fetch("https://api.openai.com/v1/models",{
   method:"GET",headers:{"Authorization":"Bearer "+key,"Accept":"application/json"},
   signal:AbortSignal.timeout(12000)
  });
  if(response.ok)return json({ready:true,provider:"OpenAI",diagnostic:"key_accepted",variants:["news","insight"],detail:"OpenAI accepted the key used by this deployed Netlify Function. Model access and credits are checked when generating."});
  let info={};try{info=await response.json()}catch{}
  const code=String(info?.error?.code||"");
  if(response.status===401){
   const expired=code==="expired_secret_key";
   return json({ready:false,diagnostic:expired?"expired_key":"rejected_key",
    error:expired?"OpenAI says the key currently deployed on Netlify is expired. Check Production / Functions variable overrides and redeploy.":
    "OpenAI rejected the key currently deployed on Netlify. Verify the correct secret, project and production environment value, then redeploy."});
  }
  if(response.status===429)return json({ready:false,diagnostic:"openai_limit",error:"OpenAI returned a rate/usage limit response. Check API billing, project limits and usage."});
  if(response.status===403)return json({ready:false,diagnostic:"openai_forbidden",error:"OpenAI denied access for the deployed API key. Check the key's project permissions."});
  return json({ready:false,diagnostic:"openai_error",error:"OpenAI validation returned HTTP "+response.status+". Try again or check OpenAI status."});
 }catch(e){
  return json({ready:false,diagnostic:"network_error",error:e?.name==="TimeoutError"||e?.name==="AbortError"?
   "OpenAI validation timed out. Check Netlify's ability to reach api.openai.com.":
   "Netlify could not reach OpenAI to validate the deployed key. Check connectivity and try again."});
 }
}
