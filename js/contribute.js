// Community card submissions go to a Google Form. Responses land in a separate
// "Góp bài ... chờ duyệt" spreadsheet; the author reviews them before anything
// is copied into the live "Contents" sheet. Nothing is merged automatically.
export const FORM_ID = "1FAIpQLSfuteYvttcnOB9x1ukTTujSoK-FsfLoxrbz4XxSZqwuIDuzVA";
export const FORM_URL = `https://docs.google.com/forms/d/e/${FORM_ID}/viewform`;
const POST_URL = `https://docs.google.com/forms/d/e/${FORM_ID}/formResponse`;

const ENTRY = {
  text: "entry.983789055",
  level: "entry.185031456",
  category: "entry.1509880255",
  pack: "entry.1101117019",
  nick: "entry.1980604277",
};
// option labels must match the form exactly
export const LEVELS = ["1 - Khởi động nhẹ", "2 - Vừa phải", "3 - Căng", "4 - Rất căng", "5 - Max đô"];

/** Sends one card idea. Google Forms answers opaquely (no-cors), so success
 *  means "the request left the device"; the author still reviews everything. */
export async function submitCard({ text, level, category, pack, nick }) {
  const body = new URLSearchParams({
    [ENTRY.text]: text,
    [ENTRY.level]: LEVELS[level - 1],
    [ENTRY.category]: category,
    [ENTRY.pack]: pack,
    [ENTRY.nick]: nick || "",
  });
  await fetch(POST_URL, { method: "POST", mode: "no-cors", body });
}
