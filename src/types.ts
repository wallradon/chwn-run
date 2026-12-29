export type Visibility = 'public' | 'private';
export type UserRole = 'user' | 'admin';

export type PaceKey = 'easy' | 'long' | 'tempo' | 'interval' | 'recovery';

export interface RunningPaces {
  easy: string;
  long: string;
  tempo: string;
  interval: string;
  recovery: string;
}

export interface HeartRateZone {
  min: number | null;
  max: number | null;
}

export interface RunningStats {
  paces: RunningPaces;
  heartRateZones: HeartRateZone[];
  details: string;
}

export interface User {
  id: string;
  username: string;
  birthDate: string | null;
  running: RunningStats;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface RunningProfileInput {
  birthDate: string | null;
  running: RunningStats;
}

export interface AdminSummary {
  users: number;
  admins: number;
  runs: number;
  upcomingRuns: number;
  participants: number;
}

export interface AdminUser extends User {
  ownedRunCount: number;
  joinedRunCount: number;
}

export interface AdminRunParticipant {
  key: string;
  userId: string | null;
  name: string;
  joinedAt: string;
  isHost: boolean;
}

export interface AdminRun {
  id: string;
  title: string;
  startsAt: string;
  details: string;
  pace: string;
  distanceKm: number | null;
  durationMin: number | null;
  location: {
    name: string;
    address: string;
    lat: number;
    lng: number;
  };
  visibility: Visibility;
  hostName: string;
  ownerId: string | null;
  joinCode: string | null;
  timeZone: string;
  createdAt: string;
  isPast: boolean;
  participantCount: number;
  participants: AdminRunParticipant[];
}

export interface AdminUserUpdate {
  username?: string;
  birthDate?: string | null;
  role?: UserRole;
  password?: string;
  running?: RunningStats;
}

export interface AdminRunUpdate {
  title?: string;
  startsAt?: string;
  details?: string;
  pace?: string;
  distanceKm?: number | null;
  durationMin?: number | null;
  locationName?: string;
  locationAddress?: string;
  lat?: number;
  lng?: number;
  visibility?: Visibility;
  hostName?: string;
  ownerId?: string | null;
  joinCode?: string | null;
  regenerateJoinCode?: boolean;
}

export interface Participant {
  name: string;
  joinedAt: string;
  isHost: boolean;
  isYou: boolean;
}

export interface RunPost {
  id: string;
  title: string;
  startsAt: string;
  details: string;
  pace: string;
  distanceKm: number | null;
  durationMin: number | null;
  location: {
    name: string;
    address: string;
    lat: number;
    lng: number;
  };
  visibility: Visibility;
  hostName: string;
  timeZone: string;
  createdAt: string;
  participantCount: number;
  participants: Participant[];
  isOwner: boolean;
  joined: boolean;
  isPast: boolean;
  /** Present only in responses to the owner of a private event. */
  joinCode?: string;
}

export interface CreatePostInput {
  title: string;
  startsAt: string;
  details: string;
  pace: string;
  distanceKm: number | null;
  durationMin: number | null;
  locationName: string;
  locationAddress: string;
  lat: number | null;
  lng: number | null;
  visibility: Visibility;
}

export type FieldErrors = Record<string, string>;

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface GeoFocus extends GeoPoint {
  nonce: number;
}
