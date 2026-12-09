export interface Actor {
  id: string;
  userId: string;
  name?: string;
  role: 'admin'|'office'|'sales';
}
