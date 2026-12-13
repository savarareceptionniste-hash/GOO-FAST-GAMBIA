import { createClient } from "npm:@supabase/supabase-js@2";
const URL=Deno.env.get("SUPABASE_URL")!, ANON=Deno.env.get("SUPABASE_ANON_KEY")!, SERVICE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin=createClient(URL,SERVICE,{auth:{persistSession:false}});
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
const GPS_MAX_AGE_SECONDS=120, GPS_MAX_ACCURACY_METERS=100, OFFER_TTL_SECONDS=25;
const json=(b:unknown,s=200)=>new Response(JSON.stringify(b),{status:s,headers:cors});
function distance(a:number,b:number,c:number,d:number){const r=(v:number)=>v*Math.PI/180, x=Math.sin(r(c-a)/2)**2+Math.cos(r(a))*Math.cos(r(c))*Math.sin(r(d-b)/2)**2;return 6371000*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x));}
async function sendExpoPushMessages(tokens:Array<{id:string;expo_push_token:string}>,rideId:string){
 const messages=tokens.map(t=>({
  to:t.expo_push_token,
  title:"Nouvelle course YOUGO",
  body:"Une demande de course est disponible. Ouvrez YOUGO Driver pour répondre.",
  sound:"default",
  priority:"high",
  ttl:25,
  channelId:"driver-offers",
  data:{type:"new_ride_offer",rideId}
 }));
 for(let offset=0;offset<messages.length;offset+=100){
  const batch=messages.slice(offset,offset+100);
  const batchTokens=tokens.slice(offset,offset+100);
  try{
   const response=await fetch("https://exp.host/--/api/v2/push/send",{
    method:"POST",
    headers:{"Accept":"application/json","Content-Type":"application/json"},
    body:JSON.stringify(batch)
   });
   if(!response.ok){console.error("Expo push request failed",response.status);continue;}
   const result=await response.json();
   const tickets=Array.isArray(result?.data)?result.data:[];
   const staleIds:string[]=[];
   tickets.forEach((ticket:any,index:number)=>{
    if(ticket?.status==="error"&&ticket?.details?.error==="DeviceNotRegistered"&&batchTokens[index]){
     staleIds.push(batchTokens[index].id);
    }
   });
   if(staleIds.length){
    await admin.from("driver_push_tokens").update({is_active:false,updated_at:new Date().toISOString()}).in("id",staleIds);
   }
  }catch(error){console.error("Expo push delivery failed",error);}
 }
}
async function notifyDriversForRide(rideId:string){
 const now=new Date().toISOString();
 const {data:offers,error:offersError}=await admin.from("ride_offers")
  .select("driver_profile_id").eq("ride_id",rideId).eq("status","pending").gt("expires_at",now);
 if(offersError)throw offersError;
 const offeredIds=[...new Set((offers??[]).map(x=>x.driver_profile_id))];
 if(!offeredIds.length)return;
 const {data:drivers,error:driversError}=await admin.from("driver_profiles")
  .select("id").in("id",offeredIds).eq("approval_status","approved").eq("availability","online");
 if(driversError)throw driversError;
 const driverIds=(drivers??[]).map(x=>x.id);
 if(!driverIds.length)return;
 const {data:tokens,error:tokensError}=await admin.from("driver_push_tokens")
  .select("id,expo_push_token").in("driver_profile_id",driverIds).eq("is_active",true);
 if(tokensError)throw tokensError;
 if(tokens?.length)await sendExpoPushMessages(tokens,rideId);
}
async function nextOffer(id:string){
 const {data,error}=await admin.rpc("dispatch_next_ride_round",{p_ride_id:id});
 if(error)throw error;
 const result=data??{assigned:false,reason:"dispatch_unavailable"};
 if(result.reason==="offers_sent"){
  try{await notifyDriversForRide(id);}catch(pushError){console.error("Could not notify offered drivers",pushError);}
 }
 return result;
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});if(req.method!=="POST")return json({error:"Method not allowed"},405);
 try{
  const ah=req.headers.get("Authorization");if(!ah?.startsWith("Bearer "))return json({error:"Authentication required"},401);
  const uc=createClient(URL,ANON,{global:{headers:{Authorization:ah}},auth:{persistSession:false}}),{data:ad,error:ae}=await uc.auth.getUser(ah.slice(7)),u=ad?.user;
  if(ae||!u)return json({error:"Invalid session"},401);const b=await req.json();
  if(b.action==="register_push_token"){
   if(typeof b.expoPushToken!=="string"||b.expoPushToken.length<20||b.expoPushToken.length>512||
    !/^(Expo|Exponent)PushToken\[[^\]]+\]$/.test(b.expoPushToken)||
    !["android","ios"].includes(b.platform))return json({error:"Invalid Expo push token or platform"},400);
   const {data:d,error:de}=await admin.from("driver_profiles").select("id,approval_status").eq("user_id",u.id).maybeSingle();
   if(de)throw de;if(!d||d.approval_status!=="approved")return json({error:"Approved driver required"},403);
   const now=new Date().toISOString();
   const {error}=await admin.from("driver_push_tokens").upsert({
    driver_profile_id:d.id,expo_push_token:b.expoPushToken,platform:b.platform,
    device_name:typeof b.deviceName==="string"?b.deviceName.slice(0,128):null,
    is_active:true,last_seen_at:now,updated_at:now
   },{onConflict:"expo_push_token"});
   if(error)throw error;
   return json({registered:true});
  }
  if(b.action==="unregister_push_token"){
   if(typeof b.expoPushToken!=="string"||b.expoPushToken.length>512)return json({error:"Invalid Expo push token"},400);
   const {data:d,error:de}=await admin.from("driver_profiles").select("id").eq("user_id",u.id).maybeSingle();
   if(de)throw de;if(!d)return json({error:"Driver profile not found"},403);
   const {error}=await admin.from("driver_push_tokens").update({is_active:false,updated_at:new Date().toISOString()})
    .eq("driver_profile_id",d.id).eq("expo_push_token",b.expoPushToken);
   if(error)throw error;
   return json({unregistered:true});
  }
  if(b.action==="apply_driver"){
   const {error}=await admin.from("driver_profiles").upsert({user_id:u.id},{onConflict:"user_id",ignoreDuplicates:true});if(error)throw error;
   const {data,error:e}=await admin.from("driver_profiles").select("id,approval_status,availability,application_submitted_at").eq("user_id",u.id).single();if(e)throw e;return json({driver:data});
  }
  if(b.action==="submit_driver_application"){
   const {data:d,error:de}=await admin.from("driver_profiles").select("id,approval_status,licence_number,service_area").eq("user_id",u.id).maybeSingle();
   if(de)throw de;if(!d)return json({error:"Driver profile not found"},403);
   if(d.approval_status==="approved"||d.approval_status==="suspended")return json({error:"This driver account cannot submit a new application"},409);
   const {data:p,error:pe}=await admin.from("profiles").select("full_name,phone,address").eq("id",u.id).single();
   if(pe)throw pe;
   if(!p?.full_name?.trim()||!p?.phone?.trim()||!p?.address?.trim()||!d.licence_number?.trim()||!d.service_area?.trim())
    return json({error:"Complete your name, phone, address, driving licence and service area before submitting"},409);
   const {data:driverDocs,error:driverDocsError}=await admin.from("driver_documents")
    .select("document_type").eq("driver_profile_id",d.id).eq("entity_type","driver_profile")
    .in("document_type",["driver_licence","national_id"]).in("review_status",["pending","approved"]);
   if(driverDocsError)throw driverDocsError;
   const driverDocTypes=new Set((driverDocs??[]).map(x=>x.document_type));
   if(!driverDocTypes.has("driver_licence")||!driverDocTypes.has("national_id"))
    return json({error:"Upload your driving licence and national ID first"},409);
   const {data:vehicles,error:vehiclesError}=await admin.from("vehicles").select("id")
    .eq("driver_profile_id",d.id).order("created_at",{ascending:true}).limit(10);
   if(vehiclesError)throw vehiclesError;
   if(!vehicles?.length)return json({error:"Register at least one vehicle before submitting"},409);
   let vehicleReady=false;
   for(const vehicle of vehicles){
    const {data:vehicleDocs,error:vehicleDocsError}=await admin.from("driver_documents")
     .select("document_type").eq("driver_profile_id",d.id).eq("entity_type","vehicle").eq("entity_id",vehicle.id)
     .in("document_type",["vehicle_registration","vehicle_insurance"]).in("review_status",["pending","approved"]);
    if(vehicleDocsError)throw vehicleDocsError;
    const types=new Set((vehicleDocs??[]).map(x=>x.document_type));
    if(types.has("vehicle_registration")&&types.has("vehicle_insurance")){vehicleReady=true;break;}
   }
   if(!vehicleReady)return json({error:"Upload the registration document and insurance for at least one vehicle"},409);
   const submittedAt=new Date().toISOString();
   const {error:updateError}=await admin.from("driver_profiles").update({application_submitted_at:submittedAt,updated_at:submittedAt})
    .eq("id",d.id).eq("user_id",u.id);
   if(updateError)throw updateError;
   return json({submitted:true,application_submitted_at:submittedAt});
  }
  if(b.action==="refresh_dispatch"){
   if(typeof b.rideId!=="string")return json({error:"rideId required"},400);
   const {data:r,error:re}=await admin.from("rides").select("id,status,passenger_user_id").eq("id",b.rideId).eq("passenger_user_id",u.id).maybeSingle();
   if(re)throw re;if(!r)return json({error:"Ride not found"},404);
   if(!["searching","offered"].includes(r.status))return json({dispatch:{assigned:false,reason:"ride_not_searchable",status:r.status}});
   return json({dispatch:await nextOffer(r.id)});
  }
  if(b.action==="get_ride_confirmation"){
   if(typeof b.rideId!=="string")return json({error:"rideId required"},400);
   const {data:r,error:re}=await admin.from("rides").select("id,status,passenger_user_id,assigned_driver_profile_id,vehicle_category").eq("id",b.rideId).eq("passenger_user_id",u.id).maybeSingle();
   if(re)throw re;if(!r)return json({error:"Ride not found"},404);
   if(!["assigned","driver_arriving","arrived","in_progress","completed"].includes(r.status)||!r.assigned_driver_profile_id)return json({confirmation:null});
   const {data:d,error:de}=await admin.from("driver_profiles").select("user_id").eq("id",r.assigned_driver_profile_id).single();if(de)throw de;
   const [{data:p,error:pe},{data:v,error:ve}]=await Promise.all([
    admin.from("profiles").select("full_name,phone").eq("id",d.user_id).single(),
    admin.from("vehicles").select("category,make,model,registration_number").eq("driver_profile_id",r.assigned_driver_profile_id).eq("category",r.vehicle_category).eq("approval_status","approved").limit(1).maybeSingle()
   ]);
   if(pe)throw pe;if(ve)throw ve;
   return json({confirmation:{driverName:p?.full_name??null,driverPhone:p?.phone??null,vehicleCategory:v?.category??r.vehicle_category,vehicleMake:v?.make??null,vehicleModel:v?.model??null,registrationNumber:v?.registration_number??null}});
  }
  if(b.action==="get_ride_tracking"){
   if(typeof b.rideId!=="string")return json({error:"rideId required"},400);
   const {data:r,error:re}=await admin.from("rides").select("id,status,passenger_user_id,assigned_driver_profile_id,pickup_lat,pickup_lng").eq("id",b.rideId).eq("passenger_user_id",u.id).maybeSingle();
   if(re)throw re;if(!r)return json({error:"Ride not found"},404);
   if(!["assigned","driver_arriving"].includes(r.status)||!r.assigned_driver_profile_id)return json({location:null});
   const {data:l,error:le}=await admin.from("driver_locations").select("latitude,longitude,recorded_at,accuracy_meters").eq("driver_profile_id",r.assigned_driver_profile_id).maybeSingle();if(le)throw le;
   if(!l||Date.now()-new Date(l.recorded_at).getTime()>90000||new Date(l.recorded_at).getTime()>Date.now())return json({location:null});
   const rad=(v:number)=>v*Math.PI/180,dLat=rad(l.latitude-r.pickup_lat),dLng=rad(l.longitude-r.pickup_lng),a=Math.sin(dLat/2)**2+Math.cos(rad(r.pickup_lat))*Math.cos(rad(l.latitude))*Math.sin(dLng/2)**2;
   const distanceMeters=6371000*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
   return json({location:{latitude:l.latitude,longitude:l.longitude,recordedAt:l.recorded_at,distanceMeters}});
  }
  if(b.action==="get_driver_ride_contact"){
   if(typeof b.rideId!=="string")return json({error:"rideId required"},400);
   const {data:d,error:de}=await admin.from("driver_profiles").select("id").eq("user_id",u.id).maybeSingle();
   if(de)throw de;if(!d)return json({error:"Driver profile not found"},403);
   const {data:r,error:re}=await admin.from("rides").select("id,status,passenger_user_id")
    .eq("id",b.rideId).eq("assigned_driver_profile_id",d.id)
    .in("status",["assigned","driver_arriving","arrived","in_progress"]).maybeSingle();
   if(re)throw re;if(!r)return json({contact:null});
   const {data:p,error:pe}=await admin.from("profiles").select("full_name,phone").eq("id",r.passenger_user_id).maybeSingle();
   if(pe)throw pe;
   return json({contact:{fullName:p?.full_name??null,phone:p?.phone??null}});
  }
  if(b.action==="cancel_driver_ride"){
   if(typeof b.rideId!=="string"||typeof b.reason!=="string"||
    !["passenger_unreachable","vehicle_issue","safety_concern","other"].includes(b.reason))
    return json({error:"A valid rideId and cancellation reason are required"},400);
   const {data:d,error:de}=await admin.from("driver_profiles").select("id").eq("user_id",u.id).maybeSingle();
   if(de)throw de;if(!d)return json({error:"Driver profile not found"},403);
   const {data:r,error:re}=await admin.from("rides").select("id,status")
    .eq("id",b.rideId).eq("assigned_driver_profile_id",d.id).maybeSingle();
   if(re)throw re;if(!r)return json({error:"Ride does not belong to this driver"},403);
   if(!["assigned","driver_arriving","arrived"].includes(r.status))
    return json({error:"This ride can no longer be cancelled by the driver"},409);
   const now=new Date().toISOString();
   const {data:updated,error:ue}=await admin.from("rides").update({
    status:"cancelled_by_driver",cancelled_at:now,updated_at:now
   }).eq("id",r.id).eq("assigned_driver_profile_id",d.id).eq("status",r.status).select("id").maybeSingle();
   if(ue)throw ue;if(!updated)return json({error:"Ride status changed; refresh before trying again"},409);
   const {error:availabilityError}=await admin.from("driver_profiles").update({availability:"offline",updated_at:now}).eq("id",d.id);
   const {error:eventError}=await admin.from("ride_events").insert({
    ride_id:r.id,actor_user_id:u.id,event_type:"cancelled_by_driver",
    event_data:{source:"driver_app",reason:b.reason}
   });
   return json({cancelled:true,availabilityUpdated:!availabilityError,eventRecorded:!eventError});
  }
  if(b.action==="get_driver_active_ride"){
   const {data:d,error:de}=await admin.from("driver_profiles").select("id").eq("user_id",u.id).maybeSingle();if(de)throw de;if(!d)return json({ride:null});
   const {data:r,error:re}=await admin.from("rides").select("id,status,vehicle_category,pickup_lat,pickup_lng,destination_lat,destination_lng").eq("assigned_driver_profile_id",d.id).in("status",["assigned","driver_arriving","arrived","in_progress"]).order("updated_at",{ascending:false}).limit(1).maybeSingle();if(re)throw re;
   return json({ride:r??null});
  }
  if(b.action==="update_ride_status"){
   if(typeof b.rideId!=="string"||!["driver_arriving","arrived","in_progress","completed"].includes(b.status))return json({error:"Valid rideId and status required"},400);
   const {data:d,error:de}=await admin.from("driver_profiles").select("id").eq("user_id",u.id).maybeSingle();if(de)throw de;if(!d)return json({error:"Driver profile not found"},403);
   const {data:r,error:re}=await admin.from("rides").select("id,status,assigned_driver_profile_id").eq("id",b.rideId).eq("assigned_driver_profile_id",d.id).maybeSingle();if(re)throw re;if(!r)return json({error:"Ride does not belong to this driver"},403);
   const allowed=(r.status==="assigned"&&b.status==="driver_arriving")||(r.status==="driver_arriving"&&b.status==="arrived")||(r.status==="arrived"&&b.status==="in_progress")||(r.status==="in_progress"&&b.status==="completed");if(!allowed)return json({error:"Invalid ride status transition"},409);
   const updates:Record<string,unknown>={status:b.status,updated_at:new Date().toISOString()};if(b.status==="in_progress")updates.started_at=new Date().toISOString();if(b.status==="completed")updates.completed_at=new Date().toISOString();
   const {data:updated,error:ue}=await admin.from("rides").update(updates).eq("id",r.id).eq("assigned_driver_profile_id",d.id).eq("status",r.status).select("id").maybeSingle();if(ue)throw ue;if(!updated)return json({error:"Ride status changed; refresh and try again"},409);
   await admin.from("ride_events").insert({ride_id:r.id,actor_user_id:u.id,event_type:b.status,event_data:{source:"driver_app"}});
   if(b.status==="completed")await admin.from("driver_profiles").update({availability:"offline",updated_at:new Date().toISOString()}).eq("id",d.id);
   return json({updated:true,status:b.status});
  }
  if(b.action==="get_offers"){
   const {data:d,error:de}=await admin.from("driver_profiles").select("id,approval_status,availability").eq("user_id",u.id).maybeSingle();
   if(de)throw de;
   if(!d||d.approval_status!=="approved"||d.availability!=="online")return json({offers:[]});
   const {data:os,error:oe}=await admin.from("ride_offers").select("id,ride_id,expires_at,offered_at").eq("driver_profile_id",d.id).eq("status","pending").order("offered_at",{ascending:false}).limit(20);
   if(oe)throw oe;if(!os?.length)return json({offers:[]});
   const rideIds=[...new Set(os.map(x=>x.ride_id))];
   const {data:rs,error:re}=await admin.from("rides").select("id,vehicle_category,pickup_lat,pickup_lng,destination_lat,destination_lng,fare_estimate_gmd,currency,requested_at,dispatch_round").in("id",rideIds);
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
   const {data:d,error:de}=await admin.from("driver_profiles").select("id,approval_status,availability").eq("user_id",u.id).single();if(de||!d||d.approval_status!=="approved"||!["online","on_trip"].includes(d.availability))return json({error:"Approved online or on-trip driver required"},403);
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
   const {data:driver,error:driverError}=await admin.from("driver_profiles").select("id,approval_status,availability").eq("user_id",u.id).eq("id",o.driver_profile_id).maybeSingle();
   if(driverError)throw driverError;
   if(!driver)return json({error:"Offer does not belong to this driver"},403);
   if(driver.approval_status!=="approved"||driver.availability!=="online")return json({error:"Driver must be approved and online to accept an offer"},409);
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