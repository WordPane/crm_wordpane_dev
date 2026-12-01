type GuestList = {
  guestEmails?: readonly string[] | null;
  guestEmail?: string | null;
};

export function meetingGuestEmails({ guestEmails, guestEmail }: GuestList): string[] {
  const emails = guestEmails?.length ? guestEmails : guestEmail ? [guestEmail] : [];
  return [...new Set(emails.map(email => email.trim().toLowerCase()).filter(Boolean))];
}
