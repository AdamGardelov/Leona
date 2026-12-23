import type { IconName } from './icons';

export type Suggestion = {
  icon: IconName;
  title: string;
  description: string;
  prompt: string;
};

const seasons = ['vinter', 'vår', 'sommar', 'höst'];

// What the start page offers, by the day and the hour: the day ahead in the morning, the weekend when it is
// near, and the week when it is about to begin.
export function suggestionsFor(now: Date): Suggestion[] {
  const day = now.getDay();
  const hour = now.getHours();
  const weekend = day === 6 || (day === 0 && hour < 16) || (day === 5 && hour >= 12);
  const weekAhead = (day === 0 && hour >= 16) || (day === 1 && hour < 12);
  const evening = hour >= 17;
  const season = seasons[Math.floor(((now.getMonth() + 1) % 12) / 3)];

  const first: Suggestion = weekAhead
    ? {
        icon: 'calendar',
        title: 'Planera veckan',
        description: 'kalendern och olästa mejl',
        prompt: 'Planera min vecka utifrån kalendern och olästa mejl.',
      }
    : weekend
      ? {
          icon: 'calendar',
          title: 'Hitta på något i helgen',
          description: 'evenemang i Göteborg och vädret',
          prompt: 'Vad kan vi hitta på i Göteborg i helgen? Ta hänsyn till vädret.',
        }
      : {
          icon: 'calendar',
          title: evening ? 'Förbered morgondagen' : 'Gå igenom dagen',
          description: 'kalendern, vädret och olästa mejl',
          prompt: evening
            ? 'Hur ser min dag ut i morgon? Kolla kalendern och vädret.'
            : 'Hur ser min dag ut? Kolla kalendern, vädret och olästa mejl.',
        };
  return [
    first,
    {
      icon: 'music',
      title: 'Konserter för mig',
      description: `i Göteborg i ${season}`,
      prompt: `Vilka konserter i Göteborg i ${season} passar min musiksmak?`,
    },
    {
      icon: 'home',
      title: 'Läget hemma',
      description: 'lampor och temperatur per rum',
      prompt: 'Hur ser det ut hemma? Lampor och temperatur per rum.',
    },
  ];
}
