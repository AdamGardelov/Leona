// The server writes its statuses and errors in English, because the model reads many of them too. The
// interface shows them in Swedish; a text that is not listed here is shown as it came.
const exact: Record<string, string> = {
  'Generating response': 'Skriver …',
  'Planning the searches': 'Planerar sökningarna',
  'Looking for what is missing': 'Letar efter det som saknas',
  'Tool limit reached; writing final answer': 'Skriver det slutliga svaret',
  'Older context or tool excerpts shortened to fit the budget':
    'Äldre innehåll kortades för att få plats',
  'Paused while you chat; continuing when Leona is free':
    'Pausad medan du chattar; fortsätter när Leona är ledig',
  'The reply was empty; asking the model to answer': 'Svaret blev tomt; försöker igen',
  'The model announced a step without taking it; asking it to continue': 'Fortsätter',
  'Extra tool calls skipped; the remaining budget is exhausted':
    'Några steg hoppades över; gränsen är nådd',
  'This model does not support tools; continuing in chat mode.':
    'Modellen kan inte använda verktyg; svarar utan dem.',
  'This model cannot see images; choose a vision model to use them.':
    'Modellen kan inte se bilder; välj en annan modell.',
  'The model used its whole output budget while thinking. Raise the thinking budget in Settings or turn Thinking off.':
    'Modellen tänkte så länge att svaret inte fick plats. Höj tänkbudgeten i inställningarna eller stäng av Tänk efter.',
  'The answer reached the output token limit and may end mid-sentence.':
    'Svaret nådde längdgränsen och kan sluta mitt i en mening.',
  'Backend restarted. Unfinished actions were not replayed; check any action whose result is unknown.':
    'Leona startades om mitt i svaret. Inget görs om av sig självt; kontrollera det som inte hann bli klart.',
  'This conversation already has an active run.': 'Leona svarar redan i den här chatten.',
  'Stop the current run before deleting this conversation.':
    'Stoppa svaret innan du tar bort chatten.',
  'This approval has expired or already been answered.':
    'Godkännandet har gått ut eller är redan besvarat.',
  'The task is already running or no model is installed.':
    'Uppgiften körs redan, eller så finns ingen modell installerad.',
  'Phone access is off. Turn on Remote:Enabled or set up Tailscale Serve.':
    'Mobilåtkomst är avstängd. Slå på Remote:Enabled eller konfigurera Tailscale Serve.',
  'Choose who the phone is for.': 'Välj vem telefonen är till.',
  'Add passwords on the computer or over HTTPS (Tailscale), not over plain Wi-Fi.':
    'Ange lösenord på datorn eller via HTTPS (Tailscale), inte över vanligt wifi.',
  'The last run is waiting for your approval. Open results to approve or decline it.':
    'Förra körningen väntar på ditt godkännande. Öppna resultatet för att svara.',
  'The last run is still working. Open results to follow it.':
    'Förra körningen pågår fortfarande. Öppna resultatet för att följa den.',
  'That career page could not be read. Check the address.':
    'Karriärsidan gick inte att läsa. Kontrollera adressen.',
  'Cannot reach Ollama. Check that it is running.':
    'Ollama går inte att nå. Kontrollera att det är igång.',
  'Speech recognition is not installed.': 'Taligenkänning är inte installerad.',
  'The recording is too long. Keep it under a minute.':
    'Inspelningen är för lång. Håll den under en minut.',
  'The recording is empty or too long.': 'Inspelningen är tom eller för lång.',
  'The recording could not be understood as audio.': 'Inspelningen gick inte att läsa som ljud.',
  'Choose between 1 and 50 e-mails and a valid action.': 'Välj mellan 1 och 50 mejl.',
  'That mailbox is not connected.': 'Brevlådan är inte ansluten.',
  'Choose a model first.': 'Välj en modell först.',
  'Connect Spotify on the computer or through Tailscale (HTTPS).':
    'Anslut Spotify på datorn eller via Tailscale (HTTPS).',
  'Paste the Client ID from your app at developer.spotify.com.':
    'Klistra in Client ID från din app på developer.spotify.com.',
  'The model did not write a usable skill. Write it yourself or try again.':
    'Modellen lyckades inte skriva färdigheten. Skriv den själv eller försök igen.',
  'Use a shorter name.': 'Använd ett kortare namn.',
  'The model could not be reached.': 'Modellen gick inte att nå.',
  'That code is wrong or has expired. Create a new one on your computer.':
    'Koden är fel eller har gått ut. Skapa en ny på datorn.',
  'Saved to memory': 'Sparat i minnet',
  'Saved skill': 'Färdigheten sparad',
  'Approval expired': 'Godkännandet gick ut',
  'Approval no longer valid': 'Godkännandet gäller inte längre',
  Declined: 'Nekades',
  Done: 'Klart',
  Sent: 'Skickat',
  Scheduled: 'Schemalagt',
  Watching: 'Bevakas',
  'No matches': 'Inga träffar',
  'No results': 'Inga träffar',
  'No passages': 'Inga träffar',
  'No memories': 'Inga minnen',
  'No expenses': 'Inga utgifter',
  'No extractable text': 'Ingen läsbar text',
  'No exact match; showed recent memories': 'Ingen exakt träff; visade de senaste minnena',
  'Read e-mail': 'Läste mejlet',
  'Saved draft': 'Utkast sparat',
  'Added event': 'Händelsen lades till',
  'Changed event': 'Händelsen ändrades',
  'Deleted event': 'Händelsen togs bort',
  'Recorded expense': 'Utgiften sparades',
  'SMHI forecast': 'Prognos från SMHI',
  'SearXNG is not configured': 'Webbsökningen är inte konfigurerad',
};

const patterns: [RegExp, string][] = [
  [/^Reading (\d+) of (\d+): (.*)$/, 'Läser $1 av $2: $3'],
  [/^Read ([\d\s,.]+) characters$/, 'Läste $1 tecken'],
  [/^(\d+) passages? matching “(.*)”$/, '$1 träffar på ”$2”'],
  [/^Lines (.+) of (.+)$/, 'Rad $1 av $2'],
  [/^Pages (.+) of (.+)$/, 'Sida $1 av $2'],
  [/^Recalled 1 memory$/, 'Mindes en sak'],
  [/^Recalled (\d+) memories$/, 'Mindes $1 saker'],
  [/^Recalled \d+ saved tool excerpts$/, 'Läser det som redan hämtats'],
  [/^Offering \d+ of \d+ tools$/, 'Väljer verktyg'],
  [/^(\d+) results?$/, '$1 träffar'],
  [/^(\d+) artists$/, '$1 artister'],
  [/^(\d+) job ads$/, '$1 jobbannonser'],
  [/^(\d+) expenses$/, '$1 utgifter'],
  [/^(\d+) concerts, (\d+) suggestions$/, '$1 konserter, $2 förslag'],
  [/^Searched (.*)$/, 'Sökte i $1'],
  [/^Read (.*)$/, 'Läste $1'],
  [/^Removed (.*)$/, 'Tog bort $1'],
  [/^(.*) is no longer available$/, '$1 finns inte längre'],
  [/^Attach at most (\d+) files per message\.$/, 'Bifoga högst $1 filer per meddelande.'],
];

export function serverText(text: string) {
  const known = exact[text];
  if (known) {
    return known;
  }
  for (const [pattern, swedish] of patterns) {
    if (pattern.test(text)) {
      return text.replace(pattern, swedish);
    }
  }
  return text;
}

const days = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag'];
// Monday is the lowest bit, as in the backend.
const shortDays = ['mån', 'tis', 'ons', 'tors', 'fre', 'lör', 'sön'];

// When a task runs, from its day bits and time rather than the server's English sentence.
export function scheduleText(bits: number, time: string) {
  const chosen = days.filter((_, i) => bits & (1 << i));
  const short = shortDays.filter((_, i) => bits & (1 << i));
  const when =
    bits === 127
      ? 'Varje dag'
      : bits === 31
        ? 'Vardagar'
        : bits === 96
          ? 'Helger'
          : chosen.length === 1
            ? `Varje ${chosen[0]}`
            : short.join(', ').replace(/^./, (letter) => letter.toUpperCase());
  return `${when} kl. ${time}`;
}
