import { Frame, H1, blue, ink } from '@/components/deck';

const towns = [
  'Short Hills', 'Millburn', 'Chatham', 'Madison', 'Florham Park',
  'Morristown', 'Bernardsville', 'Basking Ridge', 'Harding', 'Mountain Lakes',
  'Montville', 'Kinnelon', 'Lake Hopatcong', 'Spring Lake',
];

export default function Slide03() {
  return (
    <Frame pageNo="02" kicker="Why this exists">
      <div className="flex-1 grid grid-cols-[1.15fr_1fr] gap-[4vw] items-center">
        <div>
          <H1>
            It started with two friends
            <br />
            and a daily grind.
          </H1>
          <div className="mt-[3.5vh] flex flex-col gap-[2.2vh]" style={{ fontSize: '1.15vw', lineHeight: 1.6, color: '#3D4E63' }}>
            <p>
              Two friends of the founder invest in New Jersey real estate. They
              buy old houses on good lots in premium towns, tear them down or
              renovate heavily, and build something worth far more. Finding
              those houses meant scrolling Zillow and Redfin across fourteen
              towns — every single day — reading every listing for phrases like
              &ldquo;as-is&rdquo; and &ldquo;value is in the land.&rdquo;
            </p>
            <p>
              Watching them repeat that ritual, the founder saw the real
              problem: the portals are built to sell dream homes to families,
              not to help investors spot land value. So he built them a machine
              that does the daily reading for them — it sweeps every town,
              scores every listing, throws out the move-in-ready homes, and
              hands back a short list with a reason attached to each property.
            </p>
            <p style={{ color: ink, fontWeight: 600 }}>
              It runs in production today for those two founding users — not a
              demo, not a prototype.
            </p>
          </div>
        </div>
        <div
          className="rounded-[0.8vw] p-[2vw]"
          style={{ background: '#fff', border: '1px solid rgba(11,29,51,0.1)', boxShadow: '0 1vw 2.6vw rgba(11,29,51,0.08)' }}
        >
          <p className="font-mono uppercase" style={{ fontSize: '0.85vw', letterSpacing: '0.18em', color: '#5B6B7F' }}>
            Coverage — 14 premium NJ towns
          </p>
          <div className="mt-[1.8vh] flex flex-wrap gap-[0.6vw]">
            {towns.map((t) => (
              <span
                key={t}
                className="rounded-full"
                style={{
                  fontSize: '0.95vw',
                  padding: '0.45vw 1vw',
                  background: 'rgba(29,78,216,0.08)',
                  color: blue,
                  border: '1px solid rgba(29,78,216,0.2)',
                }}
              >
                {t}
              </span>
            ))}
          </div>
          <p className="mt-[2.2vh]" style={{ fontSize: '0.95vw', lineHeight: 1.5, color: '#5B6B7F' }}>
            The starting market: the towns the two founding users actually buy
            in. Deliberately narrow to prove depth — not the ceiling.
          </p>
        </div>
      </div>
    </Frame>
  );
}
