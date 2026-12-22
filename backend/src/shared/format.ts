/** Human-readable formatting for server-generated text (notifications, emails, timeline titles). */
const IST_DATE_TIME = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

const IST_DATE = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

/** e.g. "14 Jan 2027, 10:30 am IST" */
export const formatIstDateTime = (d: Date): string => `${IST_DATE_TIME.format(d)} IST`;
/** e.g. "14 Jan 2027" */
export const formatIstDate = (d: Date): string => IST_DATE.format(d);

const IST_YMD = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
/** YYYY-MM-DD of the instant's Indian calendar day (for file names and day keys). */
export const istYmd = (d: Date): string => IST_YMD.format(d);
