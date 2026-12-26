const base=Deno.env.get('SUPABASE_URL')!
const cors={'Access-Control-Allow-Origin':'https://dgonatan6176-sys.github.io','Access-Control-Allow-Headers':'content-type,apikey,authorization','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'}
const reply=(status:number)=>Response.json({ok:status===200},{status,headers:cors})
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors})
 if(req.method!=='POST')return reply(405)
 try{
 const auth=req.headers.get('Authorization')
 if(!auth?.startsWith('Bearer '))return reply(401)
 const check=await fetch(base+'/rest/v1/rpc/modo_admin',{method:'POST',headers:{apikey:Deno.env.get('SUPABASE_ANON_KEY')!,Authorization:auth,'Content-Type':'application/json'},body:'{}'})
 if(!check.ok)return reply(403)
 const {accounts}=await check.json()
 const {action,password,login,uid,mode}=await req.json()
 if(typeof password!=='string'||password.length<12||password.length>128)return reply(400)
 const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
 const admin=(path:string,method:string,data?:unknown)=>fetch(base+path,{method,headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(data)})
 const users='/auth/v1/admin/users'
 if(action==='reset'){
 if(typeof uid!=='string'||!accounts.some((a:{uid:string})=>a.uid===uid))return reply(403)
 return reply((await admin(users+'/'+uid,'PUT',{password})).ok?200:422)
 }
 if(action!=='create'||typeof login!=='string'||!/^[-_а-яёa-z0-9]{3,32}$/iu.test(login)||!['edit','read'].includes(mode))return reply(400)
 if(accounts.some((a:{login:string})=>a.login===login))return reply(409)
 const created=await admin(users,'POST',{email:crypto.randomUUID()+'@accounts.example.com',email_confirm:true,password,app_metadata:{modo_managed:'yes'}})
 if(!created.ok)return reply(422)
 const {id}=await created.json()
 const link=await admin('/rest/v1/rpc/modo_register_managed','POST',{p_uid:id,p_login:login,p_mode:mode})
 if(!link.ok){
 if(link.status===409||link.status===400||link.status===403)await admin(users+'/'+id,'DELETE')
 return reply(409)
 }
 return reply(200)
 }catch{return reply(503)}
})