import { Link } from 'react-router-dom';
import { ArrowLeft, ScrollText } from 'lucide-react';

interface TermsSection {
  heading: string;
  intro?: string;
  items: string[];
}

const TERMS_SECTIONS: TermsSection[] = [
  {
    heading: '1. Fair Gameplay',
    items: [
      'All players must participate fairly and honestly.',
      'Hacking, cheating, scripts, mods, third-party tools or any unfair advantage are strictly prohibited.',
      'Any player found cheating will be disqualified immediately.',
    ],
  },
  {
    heading: '2. Entry Fee Policy',
    items: [
      'Entry fees must be paid before the tournament registration deadline.',
      'Once a slot is confirmed, the entry fee is non-refundable, except when a tournament is cancelled by the organizer.',
      'Fake payment screenshots or fraudulent transactions will result in disqualification.',
    ],
  },
  {
    heading: '3. Tournament Rules',
    items: [
      'Players must join the room within the specified time.',
      'Players must enter the correct Room ID and Password.',
      "Using another player's registered identity is prohibited.",
      'Teaming, collusion or match-fixing is strictly prohibited.',
    ],
  },
  {
    heading: '4. Fair Result & Prize Distribution',
    items: [
      'Winners will be decided according to the official tournament scoring system.',
      'All results will be verified by the MATRIX ARENA admin team.',
      'Prize money will be distributed to verified winners within the announced payment timeline.',
      'Incorrect UPI details may delay prize payments.',
    ],
  },
  {
    heading: '5. Disqualification',
    intro: 'A player may be disqualified for:',
    items: [
      'Using hacks or cheating tools.',
      'Abusing or threatening other participants.',
      'Providing fake information or payment proof.',
      'Violating tournament rules.',
      'Manipulating match results.',
    ],
  },
  {
    heading: '6. Refund & Cancellation',
    items: [
      'If MATRIX ARENA cancels a tournament, registered players will receive a refund of their entry fee.',
      'If a player fails to join on time, no refund will be provided unless otherwise announced.',
      'Technical issues and exceptional circumstances will be reviewed by the admin team.',
    ],
  },
  {
    heading: '7. Admin Authority',
    items: [
      'Admin decisions will be based on match evidence and tournament rules.',
      'Players can submit genuine complaints with screenshots or video proof.',
      'No player will be penalized without a reasonable review of the available evidence.',
    ],
  },
  {
    heading: '8. Privacy & Security',
    items: [
      'Players must provide accurate registration information.',
      'Personal and payment information will only be used for tournament-related purposes.',
      'Never share your account password or OTP with anyone.',
    ],
  },
  {
    heading: '9. Acceptance',
    intro:
      'By registering for any paid tournament on MATRIX ARENA, players confirm that they have read, understood and agreed to these Terms & Conditions.',
    items: [],
  },
];

export function TermsPage() {
  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/profile"
          className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-xl bg-[#000000] border border-[#C6FF2E]/35 hover:border-[#C6FF2E] text-sm font-semibold text-[#C6FF2E] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Profile
        </Link>
      </div>

      <article className="bg-[#000000] border border-[#C6FF2E]/35 rounded-2xl p-5 sm:p-7 space-y-6 shadow-[0_0_28px_rgba(198,255,46,0.08)]">
        <header className="space-y-2 pb-4 border-b border-[#C6FF2E]/25">
          <div className="flex items-center gap-2.5 text-[#C6FF2E]">
            <ScrollText className="w-5 h-5 shrink-0" aria-hidden="true" />
            <h1 className="font-display text-xl sm:text-2xl font-extrabold tracking-wide text-[#C6FF2E] uppercase">
              MATRIX ARENA – TERMS &amp; CONDITIONS
            </h1>
          </div>
          <p className="text-xs sm:text-sm font-semibold text-[#C6FF2E]/85">
            Official Tournament Rules &amp; Fair Play Policy
          </p>
        </header>

        <div className="space-y-5">
          {TERMS_SECTIONS.map((section) => (
            <section
              key={section.heading}
              className="space-y-2 pb-4 border-b border-[#C6FF2E]/15 last:border-b-0 last:pb-0"
            >
              <h2 className="font-display text-base sm:text-lg font-bold tracking-wide text-[#C6FF2E]">
                {section.heading}
              </h2>
              {section.intro && (
                <p className="text-xs sm:text-sm leading-relaxed text-[#C6FF2E]/90">
                  {section.intro}
                </p>
              )}
              {section.items.length > 0 && (
                <ul className="space-y-1.5 text-xs sm:text-sm leading-relaxed text-[#C6FF2E]/90">
                  {section.items.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span className="shrink-0 font-bold text-[#C6FF2E]" aria-hidden="true">
                        -
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>

        <footer className="pt-4 border-t border-[#C6FF2E]/25 text-center">
          <p className="font-display text-sm sm:text-base font-extrabold tracking-[0.14em] text-[#C6FF2E] uppercase">
            MATRIX ARENA – PLAY FAIR. COMPETE HARD. WIN HONESTLY.
          </p>
        </footer>
      </article>
    </div>
  );
}
