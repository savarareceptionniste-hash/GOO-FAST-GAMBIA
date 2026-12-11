import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(URL, SERVICE, { auth: { persistSession: false } });
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json"
};

// Provisional MVP operating thresholds. They must be validated in field tests.
const GPS_MAX_AGE_SECONDS = 120;
const GPS_MAX_ACCURACY_METERS = 100;
const SEARCH_RADIUS_METERS = 5000;
const OFFER_TTL_SECONDS = 25;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: cors });
}
function distanceMeters(aLat: number, aLng: number, bLat: number, bLng: number) {
  const rad = (v: number) => v * Math.PI / 180;
  const dLat = rad(bLat - aLat), dLng = rad(bLng - aLng);
  const x = Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}
async function nextOffer(rideId: string) {
  const { data: ride, error: rideError } = await admin.from("rides").select("*").eq("id", rideId).single();
  if (rideError || !ride) throw new Error("Ride not found");
  if (!["searching", "offered"].includes(ride.status) || ride.assigned_driver_profile_id) {
    return { assigned: false, reason: "ride_not_searchable" };
  }

  const { data: profiles, error: profileError } = await admin
    .from("driver_profiles").select("id,user_id")
    .eq("approval_status", "approved").eq("availability", "online");
  if (profileError) throw profileError;
  if (!profiles?.length) {
    await admin.from("rides").update({ status: "no_driver_found", updated_at: new Date().toISOString() }).eq("id", rideId);
    await admin.from("ride_events").insert({ ride_id: rideId, event_type: "no_driver_found", event_data: {} });
    return { assigned: false, reason: "no_eligible_driver" };
  }

  const ids = profiles.map(p => p.id);
  const [{ data: vehicles, error: vehicleError }, { data: locations, error: locationError },
    { data: activeRides, error: activeError }, { data: oldOffers, error: offerError }] = await Promise.all([
      admin.from("vehicles").select("id,driver_profile_id,category")
        .in("driver_profile_id", ids).eq("category", ride.vehicle_category).eq("approval_status", "approved"),
      admin.from("driver_locations").select("driver_profile_id,latitude,longitude,accuracy_meters,recorded_at")
        .in("driver_profile_id", ids),
      admin.from("rides").select("assigned_driver_profile_id")
        .in("assigned_driver_profile_id", ids)
        .in("status", ["assigned", "driver_arriving", "arrived", "in_progress"]),
      admin.from("ride_offers").select("driver_profile_id").eq("ride_id", rideId)
    ]);
  if (vehicleError) throw vehicleError;
  if (locationError) throw locationError;
  if (activeError) throw activeError;
  if (offerError) throw offerError;

  const now = Date.now();
  const active = new Set((activeRides ?? []).map(r => r.assigned_driver_profile_id));
  const alreadyOffered = new Set((oldOffers ?? []).map(o => o.driver_profile_id));
  const vehicleByDriver = new Map((vehicles ?? []).map(v => [v.driver_profile_id, v]));
  const locationByDriver = new Map((locations ?? []).map(l => [l.driver_profile_id, l]));
  const candidates = profiles.flatMap(p => {
    const vehicle = vehicleByDriver.get(p.id), loc = locationByDriver.get(p.id);
    if (!vehicle || !loc || active.has(p.id) || alreadyOffered.has(p.id)) return [];
    const ageSeconds = (now - new Date(loc.recorded_at).getTime()) / 1000;
    if (ageSeconds < 0 || ageSeconds > GPS_MAX_AGE_SECONDS) return [];
    if (loc.accuracy_meters != null && loc.accuracy_meters > GPS_MAX_ACCURACY_METERS) return [];
    const distance = distanceMeters(ride.pickup_lat, ride.pickup_lng, loc.latitude, loc.longitude);
    if (distance > SEARCH_RADIUS_METERS) return [];
    return [{ profile: p, vehicle, distance }];
  }).sort((a, b) => a.distance - b.distance);

  const chosen = candidates[0];
  if (!chosen) {
    const { count } = await admin.from("ride_offers").select("*", { count: "exact", head: true }).eq("ride_id", rideId);
    if (!count) {
      await admin.from("rides").update({ status: "no_driver_found", updated_at: new Date().toISOString() }).eq("id", rideId);
      await admin.from("ride_events").insert({ ride_id: rideId, event_type: "no_driver_found", event_data: { reason: "no_eligible_candidate" } });
    } else {
      await admin.from("rides").update({ status: "searching", updated_at: new Date().toISOString() }).eq("id", rideId);
    }
    return { assigned: false, reason: "no_candidate_in_provisional_radius" };
  }

  const expiresAt = new Date(now + OFFER_TTL_SECONDS * 1000).toISOString();
  const { data: offer, error: insertError } = await admin.from("ride_offers").insert({
    ride_id: rideId, driver_profile_id: chosen.profile.id, expires_at: expiresAt
  }).select("id").single();
  if (insertError) throw insertError;
  await admin.from("rides").update({ status: "offered", updated_at: new Date().toISOString() }).eq("id", rideId);
  await admin.from("ride_events").insert({
    ride_id: rideId, event_type: "driver_offer_sent",
    event_data: { offer_id: offer.id, driver_profile_id: chosen.profile.id, distance_meters: Math.round(chosen.distance), expires_at: expiresAt }
  });
  return { assigned: false, offerId: offer.id, expiresAt, driverUserId: chosen.profile.user_id };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Authentication required" }, 401);
    const token = authHeader.slice(7);
    const userClient = createClient(URL, ANON, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false }
    });
    const { data: authData, error: authError } = await userClient.auth.getUser(token);
    const user = authData?.user;
    if (authError || !user) return json({ error: "Invalid session" }, 401);

    const body = await req.json();
    if (body.action === "request_ride") {
      const { pickup, destination, vehicleCategory } = body;
      const validPoint = (p: any) => p && Number.isFinite(p.latitude) && Number.isFinite(p.longitude)
        && p.latitude >= -90 && p.latitude <= 90 && p.longitude >= -180 && p.longitude <= 180;
      if (!validPoint(pickup) || !validPoint(destination) || !["car", "tuk_tuk"].includes(vehicleCategory)) {
        return json({ error: "Invalid pickup, destination or vehicle category" }, 400);
      }
      const { data: ride, error } = await admin.from("rides").insert({
        passenger_user_id: user.id, vehicle_category: vehicleCategory,
        pickup_lat: pickup.latitude, pickup_lng: pickup.longitude,
        destination_lat: destination.latitude, destination_lng: destination.longitude,
        status: "searching", currency: "GMD"
      }).select("id,status").single();
      if (error) throw error;
      await admin.from("ride_events").insert({
        ride_id: ride.id, actor_user_id: user.id, event_type: "ride_requested",
        event_data: { vehicle_category: vehicleCategory }
      });
      const dispatch = await nextOffer(ride.id);
      return json({ ride, dispatch });
    }

    if (body.action === "accept_offer") {
      if (typeof body.offerId !== "string") return json({ error: "offerId is required" }, 400);
      const { data: offer, error: offerError } = await admin.from("ride_offers")
        .select("id,ride_id,driver_profile_id,status,expires_at").eq("id", body.offerId).single();
      if (offerError || !offer) return json({ error: "Offer not found" }, 404);
      const { data: driver } = await admin.from("driver_profiles").select("id")
        .eq("user_id", user.id).eq("id", offer.driver_profile_id).maybeSingle();
      if (!driver) return json({ error: "This offer does not belong to this driver" }, 403);
      const { data: assignedRide, error } = await admin.rpc("accept_ride_offer", {
        p_offer_id: offer.id, p_driver_user_id: user.id
      });
      if (error) return json({ error: error.message }, 409);
      return json({ accepted: true, rideId: assignedRide });
    }

    if (body.action === "decline_offer") {
      if (typeof body.offerId !== "string") return json({ error: "offerId is required" }, 400);
      const { data: driver } = await admin.from("driver_profiles").select("id").eq("user_id", user.id).maybeSingle();
      if (!driver) return json({ error: "Driver profile not found" }, 403);
      const { data: offer, error: readError } = await admin.from("ride_offers").select("*")
        .eq("id", body.offerId).eq("driver_profile_id", driver.id).eq("status", "pending").single();
      if (readError || !offer) return json({ error: "Offer unavailable" }, 409);
      const { error: updateError } = await admin.from("ride_offers")
        .update({ status: "rejected", responded_at: new Date().toISOString() }).eq("id", offer.id);
      if (updateError) throw updateError;
      await admin.from("ride_events").insert({
        ride_id: offer.ride_id, actor_user_id: user.id, event_type: "driver_offer_declined",
        event_data: { offer_id: offer.id }
      });
      const dispatch = await nextOffer(offer.ride_id);
      return json({ declined: true, dispatch });
    }

    return json({ error: "Unsupported action" }, 400);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Unexpected server error" }, 500);
  }
});
