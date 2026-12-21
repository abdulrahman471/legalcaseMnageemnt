export interface NotificationInput {
  userId: string;
  type: string;
  title: string;
  body: string;
  link?: string | null;
}
