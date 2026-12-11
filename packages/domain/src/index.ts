export type VehicleCategory = "CAR" | "TUK_TUK";

export type RideStatus =
  | "REQUESTED"
  | "SEARCHING"
  | "OFFERED"
  | "ASSIGNED"
  | "DRIVER_ARRIVING"
  | "ARRIVED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED_BY_PASSENGER"
  | "CANCELLED_BY_DRIVER"
  | "NO_DRIVER_FOUND"
  | "EXPIRED"
  | "INCIDENT_REVIEW";

export type DriverAvailability = "OFFLINE" | "ONLINE" | "ON_TRIP";

export interface Coordinates {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  recordedAt: string;
}

export interface RideRequest {
  pickup: Coordinates;
  destination: Coordinates;
  vehicleCategory: VehicleCategory;
  currency: "GMD";
}

export interface DispatchCandidate {
  driverId: string;
  vehicleId: string;
  category: VehicleCategory;
  availability: DriverAvailability;
  approved: boolean;
  gps: Coordinates;
  activeRide: boolean;
}

export interface RideOffer {
  rideId: string;
  driverId: string;
  expiresAt: string;
}

export const RIDE_TERMINAL_STATUSES: readonly RideStatus[] = [
  "COMPLETED",
  "CANCELLED_BY_PASSENGER",
  "CANCELLED_BY_DRIVER",
  "NO_DRIVER_FOUND",
  "EXPIRED"
];
