import { Frame, H1, Tag, paper } from '@/components/deck';

const layers = [
  {
    t: 'The engine is not town-specific',
    d: 'Towns are configuration, not architecture. The same sweep-score-reject-explain loop works for any list of markets where listing data exists.',
  },
  {
    t: 'Teardowns are one thesis of many',
    d: 'The scoring layer encodes an investment thesis. Swap the signals and the same machine hunts flips, rentals, land assemblies, or estate sales.',
  },
  {
    t: 'Every decision is captured',
    d: 'Rejections with reasons and training examples are stored as labeled investor decisions — the raw material for smarter matching, a data asset no portal collects.',
  },
];

export default function Slide15() {
  return (
    <Frame dark pageNo="10" kicker="The bigger picture">
      <div className="flex-1 flex flex-col justify-center">
        <div className="flex items-center gap-[1.2vw]">
          <Tag kind="later" />
        </div>
        <H1 dark>
          14 towns was the pilot.
          <br />
          The machine underneath
          <br />
          <span style={{ color: '#7FA4F5' }}>works anywhere.</span>
        </H1>
        <p className="mt-[3vh] max-w-[54vw]" style={{ fontSize: '1.25vw', lineHeight: 1.55, color: 'rgba(247,248,250,0.75)' }}>
          What was built for two friends in New Jersey is a general pattern:
          take a market, a thesis, and a daily data feed — and turn them into a
          short, explainable list of decisions. Every serious investor, in
          every market, runs some manual version of that loop today.
        </p>
        <div className="mt-[4.5vh] grid grid-cols-3 gap-[2.5vw]">
          {layers.map(({ t, d }) => (
            <div key={t} className="pl-[1vw]" style={{ borderLeft: '0.2vw solid rgba(127,164,245,0.7)' }}>
              <p className="font-bold" style={{ fontSize: '1.2vw', color: paper }}>{t}</p>
              <p className="mt-[0.8vh]" style={{ fontSize: '0.98vw', lineHeight: 1.5, color: 'rgba(247,248,250,0.65)' }}>{d}</p>
            </div>
          ))}
        </div>
        <p className="mt-[4vh] font-mono" style={{ fontSize: '0.9vw', color: 'rgba(247,248,250,0.5)' }}>
          Expansion is a direction, not a claim — the roadmap sequences it deliberately after the core is proven.
        </p>
      </div>
    </Frame>
  );
}
