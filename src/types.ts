export type VoteValue = 'yes' | 'maybe' | 'no';
export type Amenity = 'pool' | 'wifi' | 'kitchen' | 'parking' | 'ac' | 'pets' | 'sea';

export interface GroupInput {
  name: string;
  start: string;
  end: string;
  people: number;
  /** ISO-Zeitpunkt oder leer */
  deadline: string;
}
export interface Group extends GroupInput {
  id: string;
  ownerId: string;
}
export interface Member {
  id: string;
  name: string;
}
export interface LocationInput {
  url: string;
  title: string;
  place: string;
  image: string;
  price: number | null;
  bedrooms: number | null;
  beds: number | null;
  baths: number | null;
  rating: number | null;
  ratingScale: 5 | 10;
  amenities: Amenity[];
  note: string;
  lat: number | null;
  lng: number | null;
}
/** Was der Server aus einem Airbnb-Inserat lesen konnte */
export interface Preview {
  title: string;
  place: string;
  image: string;
  bedrooms: number | null;
  beds: number | null;
  baths: number | null;
  rating: number | null;
  guests: number | null;
  lat: number | null;
  lng: number | null;
}
export interface Location extends LocationInput {
  id: string;
  addedBy: string;
  createdAt: string;
}
export interface Vote {
  locationId: string;
  memberId: string;
  value: VoteValue;
}
export interface Comment {
  id: string;
  locationId: string;
  memberId: string;
  name: string;
  text: string;
  createdAt: string;
}
export interface GroupState {
  group: Group;
  members: Member[];
  locations: Location[];
  votes: Vote[];
  comments: Comment[];
}
export interface Identity {
  memberId: string;
  token: string;
  name: string;
  groupName: string;
}
export interface JoinResult {
  groupId: string;
  memberId: string;
  token: string;
  state: GroupState;
}
