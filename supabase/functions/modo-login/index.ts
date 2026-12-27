const base=Deno.env.get('SUPABASE_URL')!
const cors={'Access-Control-Allow-Origin':'https://dgonatan6176-sys.github.io','Access-Control-Allow-Headers':'content-type,apikey','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'}
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:cors})
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors})
 if(req.method!=='POST')return reply({},405)
 const fail=()=>reply({error:'invalid'},401)
 try{
 const {login,password}=await req.json()
 if(typeof login!=='string'||!/^[-_а-яёa-z0-9]{3,32}$/iu.test(login)||typeof password!=='string'||!password||password.length>1024)return fail()
 const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
 const anon=Deno.env.get('SUPABASE_ANON_KEY')!
 const rpc=await fetch(base+'/rest/v1/rpc/modo_solo_address',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({p_login:login})})
 if(!rpc.ok)return reply({},503)
 const email=await rpc.json()
 if(!email)return fail()
 const res=await fetch(base+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:anon,'Content-Type':'application/json'},body:JSON.stringify({email,password})})
 if(!res.ok)return res.status===429?reply({},429):fail()
 const data=await res.json()
 const profile=await fetch(base+'/rest/v1/rpc/modo_solo_profile',{method:'POST',headers:{apikey:anon,Authorization:'Bearer '+data.access_token,'Content-Type':'application/json'},body:JSON.stringify({p_login:login})})
 if(!profile.ok)return fail()
 return reply({user:{id:data.user.id},access_token:data.access_token,refresh_token:data.refresh_token,expires_in:data.expires_in})
 }catch{return reply({},503)}
})