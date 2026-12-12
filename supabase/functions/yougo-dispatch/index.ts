import { createClient } from "npm:@supabase/supabase-js@2";
const URL=Deno.env.get("SUPABASE_URL")!, ANON=Deno.env.get("SUPABASE_ANON_KEY")!, SERVICE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin=createClient(URL,SERVICE,{auth:{persistSession:false}});
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const GPS_MAX_AGE_SECONDS=120, GPS_MAX_ACCURACY_METERS=100, SEARCH_RADIUS_METERS=5000, OFFER_TTL_SECONDS=25;
const json=(b:unknown,s=200)=>new Response(JSON.stringify(b),{status:s,headers:cors});
function distance(a:number,b:number,c:number,d:number){const r=(v:number)=>v*Math.PI/180, x=Math.sin(r(c-a)/2)**2+Math.cos(r(a))*Math.cos(r(c))*Math.sin(r(d-b)/2)**2;return 6371000*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x));}
async function noDrivers(id:string,reason:string){await admin.from("rides").update({status:"no_driver_found",updated_at:new Date().toISOString()}).eq("id",id);await admin.from("ride_events").insert({ride_id:id,event_type:"no_driver_found",event_data:{reason}});return{assigned:false,reason};}
async function nextOffer(id:string){
 const {data:r,error:re}=await admin.from("rides").select("*").eq("id",id).single();if(re||!r)throw new Error("Ride not found");if(!["searching","offered"].includes(r.status)||r.assigned_driver_profile_id)return{assigned:false,reason:"ride_not_searchable"};
 const {data:ps,error:pe}=await admin.from("driver_profiles").select("id,user_id").eq("approval_status","approved").eq("availability","online");if(pe)throw pe;if(!ps?.length)return noDrivers(id,"no_eligible_driver");
 const ids=ps.map(x=>x.id), [v,l,a,o]=await Promise.all([
  admin.from("vehicles").select("id,driver_profile_id,category").in("driver_profile_id",ids).eq("category",r.vehicle_category).eq("approval_status","approved"),
  admin.from("driver_locations").select("driver_profile_id,latitude,longitude,accuracy_meters,recorded_at").in("driver_profile_id",ids),
  admin.from("rides").select("assigned_driver_profile_id").in("assigned_driver_profile_id",ids).in("status",["assigned","driver_arriving","arrived","in_progress"]),
  admin.from("ride_offers").select("driver_profile_id").eq("ride_id",id)
 ]);if(v.error)throw v.error;if(l.error)throw l.error;if(a.error)throw a.error;if(o.error)throw o.error;
 const active=new Set((a.data??[]).map(x=>x.assigned_driver_profile_id)),used=new Set((o.data??[]).map(x=>x.driver_profile_id));
 const vm=new Map((v.data??[]).map(x=>[x.driver_profile_id,x])),lm=new Map((l.data??[]).map(x=>[x.driver_profile_id,x])),now=Date.now();
 const cs=ps.flatMap(p=>{const vv=vm.get(p.id),ll=lm.get(p.id);if(!vv||!ll||active.has(p.id)||used.has(p.id))return[];const age=(now-new Date(ll.recorded_at).getTime())/1000;if(age<0||age>GPS_MAX_AGE_SECONDS||(ll.accuracy_meters!=null&&ll.accuracy_meters>GPS_MAX_ACCURACY_METERS))return[];const d=distance(r.pickup_lat,r.pickup_lng,ll.latitude,ll.longitude);return d<=SEARCH_RADIUS_METERS?[{p,d}]:[];}).sort((x,y)=>x.d-y.d);
 const c=cs[0];if(!c)return noDrivers(id,"candidate_pool_exhausted");
 const expiresAt=new Date(now+OFFER_TTL_SECONDS*1000).toISOString(),{data:offer,error:oe}=await admin.from("ride_offers").insert({ride_id:id,driver_profile_id:c.p.id,expires_at:expiresAt}).select("id").single();if(oe)throw oe;
 await admin.from("rides").update({status:"offered",updated_at:new Date().toISOString()}).eq("id",id);
 await admin.from("ride_events").insert({ride_id:id,event_type:"driver_offer_sent",event_data:{offer_id:offer.id,driver_profile_id:c.p.id,distance_meters:Math.round(c.d),expires_at:expiresAt}});
 return{assigned:false,offerId:offer.id,expiresAt};
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});if(req.method!=="POST")return json({error:"Method not allowed"},405);
 try{
  const ah=req.headers.get("Authorization");if(!ah?.startsWith("Bearer "))return json({error:"Authentication required"},401);
  const uc=createClient(URL,ANON,{global:{headers:{Authorization:ah}},auth:{persistSession:false}}),{data:ad,error:ae}=await uc.auth.getUser(ah.slice(7)),u=ad?.user;
  if(ae||!u)return json({error:"Invalid session"},401);const b=await req.json();
  if(b.action==="apply_driver"){
   const {error}=await admin.from("driver_profiles").upsert({user_id:u.id},{onConflict:"user_id",ignoreDuplicates:true});if(error)throw error;
   const {data,error:e}=await admin.from("driver_profiles").select("id,approval_status,availability,licence_number,service_area,application_submitted_at").eq("user_id",u.id).single();if(e)throw e;return json({driver:data});
  }
  if(b.action==="submit_driver_application"){
   const fullName=typeof b.fullName==="string"?b.fullName.trim():"";
   const phone=typeof b.phone==="string"?b.phone.trim():"";
   const address=typeof b.address==="string"?b.address.trim():"";
   const dateOfBirth=typeof b.dateOfBirth==="string"?b.dateOfBirth.trim():"";
   const licenceNumber=typeof b.licenceNumber==="string"?b.licenceNumber.trim():"";
   const serviceArea=typeof b.serviceArea==="string"?b.serviceArea.trim():"";
   if(fullName.length<3||phone.length<7||address.length<4||!/^\\d{4}-\\d{2}-\\d{2}$/.test(dateOfBirth)||Number.isNaN(Date.parse(dateOfBirth))||new Date(dateOfBirth).toISOString().slice(0,10)!==dateOfBirth||licenceNumber.length<4||serviceArea.length<2)
    return json({error:"Complete name, phone, address, date of birth (YYYY-MM-DD), licence number and service area are required"},400);
   const {data:d,error:de}=await admin.from("driver_profiles").select("id,approval_status").eq("user_id",u.id).single();if(de||!d)return json({error:"Driver profile not found"},404);
   if(d.approval_status==="approved"||d.approval_status==="suspended")return json({error:"This driver application cannot be edited in its current status"},409);
   const {error:pe}=await admin.from("profiles").update({full_name:fullName,phone,address,date_of_birth:dateOfBirth,account_role:"driver",updated_at:new Date().toISOString()}).eq("id",u.id);if(pe)throw pe;
   const {data,error}=await admin.from("driver_profiles").update({licence_number:licenceNumber,service_area:serviceArea,application_submitted_at:new Date().toISOString(),approval_status:"pending",updated_at:new Date().toISOString()}).eq("id",d.id).select("id,approval_status,availability,licence_number,service_area,application_submitted_at").single();if(error)throw error;
   return json({driver:data,submitted:true});
  }
  if(b.action==="register_document"){
   const allowed=["driver_licence","national_id","vehicle_registration","vehicle_insurance"];
   if(!allowed.includes(b.documentType)||typeof b.storagePath!=="string"||typeof b.mimeType!=="string"||!["image/jpeg","image/png","application/pdf"].includes(b.mimeType)||typeof b.entityType!=="string"||typeof b.entityId!=="string")
    return json({error:"Invalid document details"},400);
   const {data:d,error:de}=await admin.from("driver_profiles").select("id").eq("user_id",u.id).single();if(de||!d)return json({error:"Driver application required"},403);
   const expectedPrefix=b.entityType==="driver_profile"?`${u.id}/driver_profile/${d.id}/`:`${u.id}/vehicle/${b.entityId}/`;
   if(!["driver_profile","vehicle"].includes(b.entityType)||!b.storagePath.startsWith(expectedPrefix))return json({error:"Document path does not belong to this driver"},403);
   if(b.entityType==="driver_profile"&&(!["driver_licence","national_id"].includes(b.documentType)||b.entityId!==d.id))return json({error:"Invalid driver document type"},400);
   if(b.entityType==="vehicle"){
    if(!["vehicle_registration","vehicle_insurance"].includes(b.documentType))return json({error:"Invalid vehicle document type"},400);
    const {data:v,error:ve}=await admin.from("vehicles").select("id").eq("id",b.entityId).eq("driver_profile_id",d.id).maybeSingle();if(ve)throw ve;if(!v)return json({error:"Vehicle not found"},404);
   }
   const {data:signed,error:se}=await admin.storage.from("yougo-driver-documents").createSignedUrl(b.storagePath,60);if(se||!signed)return json({error:"Uploaded file not found"},400);
   const {data:doc,error}=await admin.from("driver_documents").insert({driver_profile_id:d.id,entity_type:b.entityType,entity_id:b.entityId,document_type:b.documentType,storage_path:b.storagePath,mime_type:b.mimeType}).select("id,document_type,review_status,created_at").single();if(error)throw error;
   return json({document:doc},201);
  }
  if(b.action==="get_offers"){
   const {data:d,error:de}=await admin.from("driver_profiles").select("id").eq("user_id",u.id).maybeSingle();
   if(de)throw de;if(!d)return json({offers:[]});
   const {data:os,error:oe}=await admin.from("ride_offers").select("id,ride_id,expires_at,offered_at").eq("driver_profile_id",d.id).eq("status","pending").order("offered_at",{ascending:false}).limit(20);
   if(oe)throw oe;if(!os?.length)return json({offers:[]});
   const rideIds=[...new Set(os.map(x=>x.ride_id))];
   const {data:rs,error:re}=await admin.from("rides").select("id,vehicle_category,pickup_lat,pickup_lng,destination_lat,destination_lng,fare_estimate_gmd,currency,requested_at").in("id",rideIds);
   if(re)throw re;
   const rm=new Map((rs??[]).map(r=>[r.id,r]));
   return json({offers:os.flatMap(o=>{const ride=rm.get(o.ride_id);return ride?[{id:o.id,ride_id:o.ride_id,expires_at:o.expires_at,offered_at:o.offered_at,ride}]:[]})});
  }
  if(b.action==="register_vehicle"){
   const {data:d,error:de}=await admin.from("driver_profiles").select("id").eq("user_id",u.id).single();if(de||!d)return json({error:"Driver application required"},403);
   if(!["car","tuk_tuk"].includes(b.category)||typeof b.registrationNumber!=="string"||b.registrationNumber.trim().length<3)return json({error:"Invalid vehicle details"},400);
   const {data,error}=await admin.from("vehicles").insert({driver_profile_id:d.id,category:b.category,make:b.make??null,model:b.model??null,registration_number:b.registrationNumber.trim().toUpperCase()}).select("id,category,approval_status").single();if(error)throw error;return json({vehicle:data},201);
  }
  if(b.action==="set_availability"){
   if(typeof b.online!=="boolean")return json({error:"online boolean required"},400);
   const {data:d,error:de}=await admin.from("driver_profiles").select("id,approval_status").eq("user_id",u.id).single();
   if(de||!d||d.approval_status!=="approved")return json({error:"Approved driver required"},403);
   if(b.online){
    const {count,error:ve}=await admin.from("vehicles").select("*",{count:"exact",head:true}).eq("driver_profile_id",d.id).eq("approval_status","approved");
    if(ve)throw ve;if(!count)return json({error:"At least one approved vehicle is required"},409);
   }
   const {error}=await admin.from("driver_profiles").update({availability:b.online?"online":"offline",updated_at:new Date().toISOString()}).eq("id",d.id);
   if(error)throw error;return json({availability:b.online?"online":"offline"});
  }
  if(b.action==="update_location"){
   const {data:d,error:de}=await admin.from("driver_profiles").select("id,approval_status,availability").eq("user_id",u.id).single();if(de||!d||d.approval_status!=="approved"||d.availability!=="online")return json({error:"Approved online driver required"},403);
   if(!Number.isFinite(b.latitude)||!Number.isFinite(b.longitude)||b.latitude< -90||b.latitude>90||b.longitude< -180||b.longitude>180||(b.accuracyMeters!=null&&(!Number.isFinite(b.accuracyMeters)||b.accuracyMeters<0)))return json({error:"Invalid GPS coordinates"},400);
   const {error}=await admin.from("driver_locations").upsert({driver_profile_id:d.id,latitude:b.latitude,longitude:b.longitude,accuracy_meters:b.accuracyMeters??null,recorded_at:new Date().toISOString(),updated_at:new Date().toISOString()},{onConflict:"driver_profile_id"});if(error)throw error;return json({locationUpdated:true});
  }
  if(b.action==="request_ride"){
   const valid=(p:any)=>p&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&p.latitude>=-90&&p.latitude<=90&&p.longitude>=-180&&p.longitude<=180;
   if(!valid(b.pickup)||!valid(b.destination)||!["car","tuk_tuk"].includes(b.vehicleCategory))return json({error:"Invalid pickup, destination or vehicle category"},400);
   const {data:r,error}=await admin.from("rides").insert({passenger_user_id:u.id,vehicle_category:b.vehicleCategory,pickup_lat:b.pickup.latitude,pickup_lng:b.pickup.longitude,destination_lat:b.destination.latitude,destination_lng:b.destination.longitude,status:"searching",currency:"GMD"}).select("id,status").single();if(error)throw error;
   await admin.from("ride_events").insert({ride_id:r.id,actor_user_id:u.id,event_type:"ride_requested",event_data:{vehicle_category:b.vehicleCategory}});
   return json({ride:r,dispatch:await nextOffer(r.id)});
  }
  if(b.action==="accept_offer"){
   if(typeof b.offerId!=="string")return json({error:"offerId required"},400);
   const {data:o,error:oe}=await admin.from("ride_offers").select("id,driver_profile_id").eq("id",b.offerId).single();if(oe||!o)return json({error:"Offer not found"},404);
   const {data:d}=await admin.from("driver_profiles").select("id").eq("user_id",u.id).eq("id",o.driver_profile_id).maybeSingle();if(!d)return json({error:"Offer does not belong to this driver"},403);
   const {data:rideId,error}=await admin.rpc("accept_ride_offer",{p_offer_id:o.id,p_driver_user_id:u.id});if(error)return json({error:error.message},409);return json({accepted:true,rideId});
  }
  if(["decline_offer","expire_offer"].includes(b.action)){
   if(typeof b.offerId!=="string")return json({error:"offerId required"},400);
   const {data:d}=await admin.from("driver_profiles").select("id").eq("user_id",u.id).maybeSingle();if(!d)return json({error:"Driver profile not found"},403);
   const {data:o,error:oe}=await admin.from("ride_offers").select("*").eq("id",b.offerId).eq("driver_profile_id",d.id).eq("status","pending").single();if(oe||!o)return json({error:"Offer unavailable"},409);
   if(b.action==="expire_offer"&&new Date(o.expires_at).getTime()>Date.now())return json({error:"Offer has not expired"},409);
   const status=b.action==="decline_offer"?"rejected":"expired",{error}=await admin.from("ride_offers").update({status,responded_at:new Date().toISOString()}).eq("id",o.id);if(error)throw error;
   await admin.from("ride_events").insert({ride_id:o.ride_id,actor_user_id:u.id,event_type:b.action==="decline_offer"?"driver_offer_declined":"driver_offer_expired",event_data:{offer_id:o.id}});
   return json({[b.action==="decline_offer"?"declined":"expired"]:true,dispatch:await nextOffer(o.ride_id)});
  }
  return json({error:"Unsupported action"},400);
 }catch(e){return json({error:e instanceof Error?e.message:"Unexpected server error"},500);}
});