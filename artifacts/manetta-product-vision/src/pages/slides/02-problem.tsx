import { Frame, H1, blue } from '@/components/deck';

const pains = [
  {
    n: '01',
    t: 'Portals are built for homebuyers',
    d: 'Zillow and Redfin rank by curb appeal and photos. An investor hunting land value and rebuild economics has to read against the grain of every page.',
  },
  {
    n: '02',
    t: 'The signal is buried in prose',
    d: '"As-is." "Value is in the land." "Cash buyers only." The best clues live in listing descriptions — findable only by reading every listing, every day.',
  },
  {
    n: '03',
    t: 'Screening is a daily grind',
    d: 'Covering a dozen-plus towns means re-running the same searches and re-reading the same inventory. Miss a day and the good lot is gone.',
  },
  {
    n: '04',
    t: 'No shared workspace',
    d: 'Partners trade links over text messages. Notes, rejections, and underwriting assumptions live in nobody\u2019s system and get lost.',
  },
];

export default function Slide02() {
  return (
    <Frame pageNo="03" kicker="The problem">
      <div className="mt-[4vh]">
        <H1>
          Investors hunt for deals inside tools
          <br />
          built to sell dream homes.
        </H1>
        <p className="mt-[2.5vh] max-w-[46vw]" style={{ fontSize: '1.2vw', lineHeight: 1.55, color: '#5B6B7F' }}>
          Buyers of every kind now search online — NAR&rsquo;s 2024 buyer
          research shows the search overwhelmingly starts there. But the tools
          they search with optimize for move-in-ready, not tear-it-down.
        </p>
      </div>
      <div className="flex-1 grid grid-cols-2 gap-x-[3vw] gap-y-[3.5vh] mt-[4.5vh] content-start">
        {pains.map((p) => (
          <div key={p.n} className="flex gap-[1.2vw]">
            <span className="font-mono font-bold" style={{ fontSize: '1.1vw', color: blue }}>
              {p.n}
            </span>
            <div>
              <h3 className="font-bold" style={{ fontSize: '1.35vw' }}>
                {p.t}
              </h3>
              <p className="mt-[0.8vh]" style={{ fontSize: '1.05vw', lineHeight: 1.5, color: '#5B6B7F' }}>
                {p.d}
              </p>
            </div>
          </div>
        ))}
      </div>
    </Frame>
  );
}
